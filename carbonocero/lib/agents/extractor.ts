import Fuse from "fuse.js";
import { MATERIALS, getMaterial, type Country, type Material } from "../data";
import { detectColumns, readTable, type RawTable } from "../parse";
import { normalizeText, parseNumber, round } from "../text";
import { kgPerUnit, normalizeUnit } from "../units";
import { llmClassify, llmEnabled } from "../llm";

export interface LineItem {
  row: number; // fila en el archivo (1-based)
  description: string;
  unit: string; // unidad normalizada
  unitRaw: string;
  qty: number;
  unitPrice: number | null;
  total: number | null; // costo del renglón en moneda local
  materialId: string | null;
  confidence: number;
  method: "regla" | "similitud" | "ia" | "manual" | "sin_match";
  kgPerUnit: number | null;
  qtyKg: number | null;
  note: string;
  needsReview: boolean;
}

export interface ExtractResult {
  items: LineItem[];
  warnings: string[];
  provider: string;
}

export const REVIEW_THRESHOLD = 0.7;

/** Orden de prioridad: lo más específico primero (p. ej. concreto antes que cemento). */
const PRIORITY = [
  "concreto_adicionado_210", "concreto_210", "bloque_concreto",
  "acero_corrugado_eaf", "alambre_acero", "acero_corrugado",
  "aluminio_reciclado", "aluminio_primario",
  "cemento_adicionado_ip", "cemento_tipo_i",
];
const ORDERED: Material[] = [
  ...PRIORITY.map((id) => getMaterial(id)!),
  ...MATERIALS.filter((m) => !PRIORITY.includes(m.id)),
];

const fuse = new Fuse(
  MATERIALS.flatMap((m) => m.aliases.map((a) => ({ id: m.id, alias: normalizeText(a) }))),
  { keys: ["alias"], includeScore: true, threshold: 0.5, ignoreLocation: true },
);

export function matchByRules(description: string): Material | null {
  const d = normalizeText(description);
  const test = (p: string) => new RegExp(p).test(d);
  for (const m of ORDERED) {
    const { all = [], any = [], none = [] } = m.match;
    if (all.length && !all.every(test)) continue;
    if (any.length && !any.some(test)) continue;
    if (none.some(test)) continue;
    if (!all.length && !any.length) continue;
    return m;
  }
  return null;
}

export function matchMaterial(description: string): { material: Material | null; confidence: number; method: LineItem["method"] } {
  const byRule = matchByRules(description);
  if (byRule) return { material: byRule, confidence: 0.95, method: "regla" };
  const best = fuse.search(normalizeText(description))[0];
  if (best && best.score !== undefined) {
    // la similitud difusa nunca supera el umbral: siempre pasa por revisión humana
    const conf = round(Math.min(0.65, 1 - best.score), 2);
    return { material: getMaterial(best.item.id)!, confidence: conf, method: "similitud" };
  }
  return { material: null, confidence: 0, method: "sin_match" };
}

/** Recalcula kg y estado de revisión de un renglón (también al corregir manualmente). */
export function resolveItem(item: LineItem, country: Country): LineItem {
  const material = item.materialId ? getMaterial(item.materialId) : undefined;
  if (!material) {
    return { ...item, kgPerUnit: null, qtyKg: null, needsReview: true, note: "Material no identificado en el catálogo" };
  }
  const conv = kgPerUnit(material, item.unit, item.description, country);
  const qtyKg = conv.kgPerUnit !== null ? round(item.qty * conv.kgPerUnit, 3) : null;
  return {
    ...item,
    kgPerUnit: conv.kgPerUnit,
    qtyKg,
    note: conv.note,
    needsReview: item.method !== "manual" && (item.confidence < REVIEW_THRESHOLD || qtyKg === null),
  };
}

/** AGENTE 1 · Extractor de metrados / presupuestos. */
export async function extract(fileName: string, data: ArrayBuffer, country: Country): Promise<ExtractResult> {
  return extractTable(await readTable(fileName, data), country);
}

/** Mismo Agente 1 para cualquier fuente tabular: archivo, Google Sheets en vivo, texto capturado o estimación. */
export async function extractTable(table: RawTable, country: Country): Promise<ExtractResult> {
  const cols = detectColumns(table);
  const warnings: string[] = [];
  const items: LineItem[] = [];

  for (let r = cols.headerRow + 1; r < table.rows.length; r++) {
    const row = table.rows[r];
    const description = String(row[cols.desc] ?? "").trim();
    const unitRaw = String(row[cols.unit] ?? "").trim();
    const qty = parseNumber(row[cols.qty], country.decimal);
    if (!description || !unitRaw || qty === null || qty <= 0) continue; // títulos, subtotales, vacíos
    const unitPrice = cols.price !== null ? parseNumber(row[cols.price], country.decimal) : null;
    let total = cols.total !== null ? parseNumber(row[cols.total], country.decimal) : null;
    if (total === null && unitPrice !== null) total = round(qty * unitPrice, 2);
    if (total !== null && unitPrice !== null && Math.abs(total - qty * unitPrice) > Math.max(1, total * 0.01)) {
      warnings.push(`Fila ${r + 1}: el parcial (${total}) no coincide con cantidad × P.U. (${round(qty * unitPrice)}).`);
    }
    const m = matchMaterial(description);
    items.push(
      resolveItem(
        {
          row: r + 1, description, unit: normalizeUnit(unitRaw), unitRaw, qty, unitPrice, total,
          materialId: m.material?.id ?? null, confidence: m.confidence, method: m.method,
          kgPerUnit: null, qtyKg: null, note: "", needsReview: true,
        },
        country,
      ),
    );
  }

  if (!items.length) throw new Error("No se encontraron renglones con cantidad válida en el archivo.");

  // Agente 1 + IA: solo para renglones dudosos, nunca para los resueltos por regla.
  const doubtful = items.filter((i) => i.method !== "regla");
  if (doubtful.length && llmEnabled()) {
    try {
      const res = await llmClassify(doubtful.map((i) => ({ index: i.row, description: i.description, unit: i.unitRaw })));
      for (const r of res) {
        const idx = items.findIndex((i) => i.row === r.index);
        if (idx < 0 || !r.material_id) continue;
        items[idx] = resolveItem(
          { ...items[idx], materialId: r.material_id, confidence: round(r.confidence, 2), method: "ia" },
          country,
        );
      }
    } catch (e) {
      warnings.push(`IA no disponible, se usó el modo determinista (${(e as Error).message.slice(0, 120)}).`);
    }
  }

  const review = items.filter((i) => i.needsReview).length;
  if (review) warnings.push(`${review} renglón(es) requieren revisión manual del material o la unidad.`);
  return { items, warnings, provider: llmEnabled() ? "ia" : "determinista" };
}
