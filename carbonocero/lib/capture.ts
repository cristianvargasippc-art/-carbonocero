import type { Cell, RawTable } from "./parse";
import { normalizeText, parseNumber } from "./text";
import { llmCaptureRows, llmEnabled, llmLastUsed, llmName } from "./llm";
import { normalizeUnit } from "./units";

/**
 * Agente de captura: convierte texto libre (pedido de WhatsApp, nota de obra, correo, dictado)
 * en una tabla Descripción / Unidad / Cantidad / P.U. que luego procesa el Agente 1.
 * Con IA (Claude o Gemini) estructura frases complejas; sin clave usa un analizador determinista.
 */
export interface CapturedRow { description: string; unit: string; qty: number; unitPrice: number | null }

const UNIT_RE =
  "(bolsas?|bls|sacos?|bultos?|m3|m³|metros? cubicos?|m2|m²|metros? cuadrados?|kg|kilos?|kilogramos?|toneladas?|ton|tn|t|varillas?|barras?|und|unidades?|piezas?|pzas?|pza|millares?|millar|galones?|gal|gln|p2|pies?2|ml|metros? lineales?|cubetas?|planchas?|tubos?)";
const NUM = "(\\d[\\d.,]*)";

const UNIT_MAP: [RegExp, string, number][] = [
  [/^(toneladas?|ton|tn|t)$/, "kg", 1000],
  [/^(millares?|millar)$/, "und", 1000],
  [/^metros? cubicos?$|^m³$/, "m3", 1],
  [/^metros? cuadrados?$|^m²$/, "m2", 1],
  [/^metros? lineales?$/, "ml", 1],
  [/^(kilos?|kilogramos?)$/, "kg", 1],
  [/^(tubos?|planchas?)$/, "und", 1],
];

function normUnit(u: string): { unit: string; factor: number } {
  const n = normalizeText(u).trim();
  for (const [re, unit, factor] of UNIT_MAP) if (re.test(n)) return { unit, factor };
  return { unit: normalizeUnit(n) || n, factor: 1 };
}

function clean(desc: string): string {
  return desc.replace(/^(de|del|para)\s+/i, "").replace(/[.;:,\-–]+$/, "").replace(/\s+/g, " ").trim();
}

/** Analizador determinista: cubre "120 bolsas de cemento", "fierro 1/2: 2 toneladas", "ladrillo 3 millares". */
export function parseTextDeterministic(text: string, decimal: "." | ","): CapturedRow[] {
  const out: CapturedRow[] = [];
  const segments = text
    .split(/\r?\n|;|•|(?:^|\s)-\s|\s\+\s/)
    .map((s) => s.trim())
    .filter((s) => s.length > 2);
  const a = new RegExp(`^${NUM}\\s*${UNIT_RE}\\b\\.?\\s*(?:de\\s+)?(.+)$`, "i");
  const b = new RegExp(`^(.+?)[:=\\s]+${NUM}\\s*${UNIT_RE}\\b\\.?(.*)$`, "i");
  const price = /(?:a|@|p\.?u\.?|precio)\s*(?:s\/|\$|bs|q|rd\$)?\s*(\d[\d.,]*)\s*(?:c\/u|cada uno|la unidad|por unidad)?/i;

  for (const raw of segments) {
    const seg = raw.replace(/^\s*(\d+[.)]|[*·])\s+/, "");
    let m = seg.match(a);
    let qtyStr: string, unitStr: string, desc: string;
    if (m) { [, qtyStr, unitStr, desc] = m; }
    else if ((m = seg.match(b))) { [, desc, qtyStr, unitStr] = m; desc = `${desc} ${m[4] ?? ""}`; }
    else continue;
    const qty = parseNumber(qtyStr, decimal);
    if (qty === null || qty <= 0) continue;
    const { unit, factor } = normUnit(unitStr);
    let unitPrice: number | null = null;
    const pm = desc.match(price);
    if (pm) { unitPrice = parseNumber(pm[1], decimal); desc = desc.replace(price, ""); }
    const d = clean(desc);
    if (d.length < 3) continue;
    out.push({ description: d, unit, qty: qty * factor, unitPrice: unitPrice !== null && factor !== 1 ? unitPrice / factor : unitPrice });
  }
  return out;
}

export function rowsToTable(rows: CapturedRow[]): RawTable {
  const header: Cell[] = ["Descripción", "Unidad", "Cantidad", "Precio unitario"];
  return { rows: [header, ...rows.map((r) => [r.description, r.unit, r.qty, r.unitPrice] as Cell[])] };
}

export async function captureFromText(text: string, decimal: "." | ","): Promise<{ table: RawTable; method: string; rows: number }> {
  const trimmed = text.slice(0, 8000);
  if (llmEnabled()) {
    try {
      const rows = await llmCaptureRows(trimmed);
      if (rows.length) return { table: rowsToTable(rows), method: `${llmLastUsed() ?? llmName()} estructuró el texto`, rows: rows.length };
    } catch { /* se usa el analizador determinista */ }
  }
  const rows = parseTextDeterministic(trimmed, decimal);
  if (!rows.length) {
    throw new Error("No encontré cantidades con unidad en el texto. Escribe una línea por material, por ejemplo: «120 bolsas de cemento Tipo I» o «fierro 1/2: 2 toneladas».");
  }
  return { table: rowsToTable(rows), method: "Analizador determinista (sin IA)", rows: rows.length };
}
