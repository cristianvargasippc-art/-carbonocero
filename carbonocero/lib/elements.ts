import type { Simulation } from "./agents/simulator";
import type { Optimization } from "./agents/substitutor";
import { shortName } from "./format";

/** Agrupa el carbono por sistema constructivo, para pintarlo sobre el plano y la maqueta. */
export type GroupId = "estructura" | "muros" | "vanos" | "acabados";
export interface ElementGroup {
  id: GroupId;
  label: string;
  co2Before: number;
  co2After: number;
  material: string;
  materialAfter: string;
  changed: boolean;
  color: string;
  colorAfter: string;
}

const GROUP_OF = (materialId: string, category: string): GroupId => {
  if (["Concreto", "Cemento", "Acero", "Agregados", "Madera"].includes(category)) return "estructura";
  if (category === "Mampostería") return "muros";
  if (category === "Metales" || materialId === "vidrio") return "vanos";
  return "acabados";
};

const META: Record<GroupId, { label: string; color: string; colorAfter: string }> = {
  estructura: { label: "Estructura (losas, vigas, columnas)", color: "#9aa3ad", colorAfter: "#4fd08b" },
  muros: { label: "Muros y tabiques", color: "#d0704f", colorAfter: "#4fd08b" },
  vanos: { label: "Ventanas y carpintería", color: "#8ec5e8", colorAfter: "#4fd08b" },
  acabados: { label: "Acabados e instalaciones", color: "#e2cf9e", colorAfter: "#e2cf9e" },
};

export function elementGroups(sim: Simulation, opt: Optimization): ElementGroup[] {
  const subs = new Map(opt.substitutions.filter((s) => s.accepted).map((s) => [s.fromId, s]));
  const acc = new Map<GroupId, ElementGroup & { top: number; subTop: number }>();
  for (const m of sim.byMaterial) {
    const g = GROUP_OF(m.materialId, m.category);
    const s = subs.get(m.materialId);
    const cur = acc.get(g) ?? { id: g, ...META[g], co2Before: 0, co2After: 0, material: "", materialAfter: "", changed: false, top: -1, subTop: -1 };
    cur.co2Before += m.co2Kg;
    cur.co2After += s ? s.co2AfterKg : m.co2Kg;
    if (m.co2Kg > cur.top) { cur.top = m.co2Kg; cur.material = shortName(m.name); }
    if (s && m.co2Kg > cur.subTop) { cur.subTop = m.co2Kg; cur.materialAfter = shortName(s.toName); cur.changed = true; }
    acc.set(g, cur);
  }
  const order: GroupId[] = ["estructura", "muros", "vanos", "acabados"];
  return order.filter((g) => acc.has(g)).map((g) => {
    const { top: _t, subTop: _s, ...rest } = acc.get(g)!;
    return { ...rest, materialAfter: rest.changed ? rest.materialAfter : rest.material, colorAfter: rest.changed ? rest.colorAfter : rest.color };
  });
}

/** Intensidad de carbono incorporado por m² y su lectura frente a rangos de referencia (A1–A3, concreto armado). */
export function intensity(co2Kg: number, areaM2: number) {
  const v = areaM2 > 0 ? co2Kg / areaM2 : 0;
  const band = v < 250 ? { label: "bajo", tone: "good" } : v < 450 ? { label: "típico", tone: "mid" } : { label: "alto", tone: "bad" };
  return { value: v, ...band };
}
