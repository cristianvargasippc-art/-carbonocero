import type { LineItem } from "./agents/extractor";
import { normalizeText } from "./text";
import type { Cell, RawTable } from "./parse";

/** Tipología del proyecto: define ratios de metrado y la distribución del plano. */
export type ProjectKind = "vivienda" | "colegio" | "edificio";

export interface ProjectInfo {
  kind: ProjectKind;
  areaM2: number; // área techada total
  floors: number;
  source: "parametros" | "inferido";
  note: string;
}

export const KIND_LABEL: Record<ProjectKind, string> = {
  vivienda: "Vivienda unifamiliar",
  colegio: "Módulo educativo",
  edificio: "Edificio multifamiliar",
};

/**
 * Ratios referenciales de consumo por m² techado (estructura aporticada de concreto armado con
 * albañilería de cierre). Son órdenes de magnitud públicos para prefactibilidad; el metrado real
 * siempre manda. Unidades: m3, kg, bolsas, und, m2, gln, p2.
 */
export const RATIOS: Record<ProjectKind, Record<string, number>> = {
  vivienda: { concreto: 0.2, acero: 18, cemento: 0.45, ladrillo: 55, arena: 0.1, grava: 0.08, ceramico: 0.85, pintura: 0.1, vidrio: 0.06, pvc: 0.12, madera: 3, aluminio: 0.3 },
  colegio: { concreto: 0.26, acero: 24, cemento: 0.5, ladrillo: 45, arena: 0.11, grava: 0.09, ceramico: 0.9, pintura: 0.12, vidrio: 0.1, pvc: 0.1, madera: 3.5, aluminio: 0.6 },
  edificio: { concreto: 0.32, acero: 32, cemento: 0.35, ladrillo: 40, arena: 0.08, grava: 0.06, ceramico: 0.95, pintura: 0.12, vidrio: 0.12, pvc: 0.15, madera: 2.5, aluminio: 1 },
};

/** Descripciones redactadas para que el Agente 1 las reconozca por reglas (confianza alta). */
const ROW_DEF: { key: string; desc: string; unit: string }[] = [
  { key: "concreto", desc: "Concreto premezclado f'c=210 kg/cm2 (losas, vigas y columnas)", unit: "m3" },
  { key: "acero", desc: "Acero corrugado fy=4200 kg/cm2 Grado 60", unit: "kg" },
  { key: "cemento", desc: "Cemento Portland Tipo I (morteros y falso piso)", unit: "bls" },
  { key: "ladrillo", desc: "Ladrillo de arcilla King Kong 18 huecos (muros)", unit: "und" },
  { key: "arena", desc: "Arena gruesa", unit: "m3" },
  { key: "grava", desc: "Piedra chancada 1/2\"", unit: "m3" },
  { key: "ceramico", desc: "Revestimiento cerámico / porcelanato en pisos", unit: "m2" },
  { key: "pintura", desc: "Pintura látex base agua", unit: "gln" },
  { key: "vidrio", desc: "Vidrio templado 6 mm en ventanas", unit: "m2" },
  { key: "pvc", desc: "Tubería PVC SAP 4\" x 3 m (desagüe)", unit: "und" },
  { key: "madera", desc: "Madera tornillo para encofrado", unit: "p2" },
  { key: "aluminio", desc: "Perfil de aluminio para ventanas", unit: "kg" },
];

export interface EstimateParams {
  kind: ProjectKind;
  areaM2: number;
  floors: number;
}

export function validateParams(p: EstimateParams): EstimateParams {
  const kind = (["vivienda", "colegio", "edificio"] as const).includes(p.kind) ? p.kind : "vivienda";
  const areaM2 = Number(p.areaM2);
  const floors = Math.round(Number(p.floors));
  if (!Number.isFinite(areaM2) || areaM2 < 20 || areaM2 > 50000) throw new Error("El área techada debe estar entre 20 y 50 000 m²");
  if (!Number.isFinite(floors) || floors < 1 || floors > 30) throw new Error("El número de pisos debe estar entre 1 y 30");
  return { kind, areaM2, floors };
}

/** Metrado paramétrico (prefactibilidad) como tabla: Descripción, Unidad, Cantidad. */
export function estimateTable(p: EstimateParams): RawTable {
  const r = RATIOS[p.kind];
  const rows = ROW_DEF.map((d) => {
    const q = r[d.key] * p.areaM2;
    const qty = ["und", "bls", "kg", "p2"].includes(d.unit) ? Math.ceil(q) : Math.round(q * 100) / 100;
    return [d.desc, d.unit, qty] as Cell[];
  });
  return { rows: [["Descripción", "Unidad", "Cantidad"], ...rows] };
}

const KIND_WORDS: [ProjectKind, RegExp][] = [
  ["colegio", /\b(colegio|escuela|aula|aulas|educativ|inicial|liceo|institucion educ)/],
  ["edificio", /\b(edificio|torre|departamento|multifamiliar|condominio|pisos)\b/],
  ["vivienda", /\b(vivienda|casa|habitacional|unifamiliar|hogar)/],
];

/** Deduce tipología, pisos y área a partir del nombre del proyecto y del concreto metrado. */
export function inferProject(items: LineItem[], hint: string): ProjectInfo {
  const h = normalizeText(hint);
  const kind = KIND_WORDS.find(([, re]) => re.test(h))?.[0] ?? "vivienda";
  const fm = h.match(/(\d{1,2})\s*(pisos|niveles|plantas)/);
  const concreteM3 = items
    .filter((i) => i.materialId?.startsWith("concreto") && i.qtyKg)
    .reduce((s, i) => s + (i.qtyKg ?? 0) / 2400, 0);
  const ratio = RATIOS[kind].concreto;
  const areaM2 = concreteM3 > 0 ? Math.max(40, Math.round(concreteM3 / ratio)) : 120;
  const floors = fm ? Math.min(30, Math.max(1, Number(fm[1]))) : kind === "edificio" ? 5 : kind === "vivienda" ? 2 : 1;
  return {
    kind, areaM2, floors, source: "inferido",
    note: concreteM3 > 0
      ? `Área estimada a partir de ${Math.round(concreteM3)} m³ de concreto ÷ ${ratio} m³/m² (ratio referencial de ${KIND_LABEL[kind].toLowerCase()}).`
      : "Sin concreto en el presupuesto: se usa un área referencial de 120 m².",
  };
}
