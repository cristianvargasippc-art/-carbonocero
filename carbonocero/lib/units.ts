import type { Country, Material } from "./data";
import { normalizeText } from "./text";

/** Sinónimos de unidades usados en presupuestos de Latinoamérica. */
const UNIT_ALIASES: Record<string, string> = {
  bls: "bls", bl: "bls", bol: "bls", bolsa: "bls", bolsas: "bls", saco: "bls", sacos: "bls", bulto: "bls", bultos: "bls", sc: "bls",
  und: "und", un: "und", u: "und", unid: "und", unidad: "und", unidades: "und", pza: "und", pieza: "und", piezas: "und", pz: "und", ud: "und",
  var: "var", varilla: "var", varillas: "var", barra: "var", barras: "var", cabilla: "var",
  kg: "kg", kgs: "kg", kilo: "kg", kilos: "kg", kilogramo: "kg", kilogramos: "kg",
  t: "t", tn: "t", ton: "t", tons: "t", tonelada: "t", toneladas: "t",
  qq: "qq", quintal: "qq", quintales: "qq",
  m3: "m3", "m³": "m3", mc: "m3", "mts3": "m3",
  m2: "m2", "m²": "m2", "mts2": "m2",
  m: "m", ml: "ml", mts: "m", metro: "m", metros: "m",
  gln: "gln", gl: "gln", gal: "gln", galon: "gln", galones: "gln",
  l: "l", lt: "l", lts: "l", litro: "l", litros: "l",
  cubeta: "cubeta", cubetas: "cubeta", balde: "cubeta",
  p2: "p2", pt: "p2", "pie2": "p2", "pie tablar": "p2", pies: "p2",
  millar: "millar", mll: "millar", mil: "millar",
  rollo: "rollo", rollos: "rollo", caja: "caja", cajas: "caja",
};

export function normalizeUnit(raw: string): string {
  const u = normalizeText(raw).replace(/\./g, "").replace(/\s+/g, " ").trim();
  return UNIT_ALIASES[u] ?? UNIT_ALIASES[u.replace(/\s/g, "")] ?? u;
}

/** kg por metro lineal de barra corrugada según diámetro nominal. */
const REBAR_KG_M: Array<{ re: RegExp; kgm: number; label: string }> = [
  { re: /(\b1\s*"|\b1\s*pulg|#\s*8\b|\b25\s*mm)/, kgm: 3.973, label: '1"' },
  { re: /(3\/4|#\s*6\b|\b19\s*mm|\b20\s*mm)/, kgm: 2.235, label: '3/4"' },
  { re: /(5\/8|#\s*5\b|\b16\s*mm)/, kgm: 1.552, label: '5/8"' },
  { re: /(1\/2|#\s*4\b|\b12\.7\s*mm)/, kgm: 0.994, label: '1/2"' },
  { re: /(\b12\s*mm)/, kgm: 0.888, label: "12 mm" },
  { re: /(3\/8|#\s*3\b|\b10\s*mm|\b9\.5\s*mm)/, kgm: 0.56, label: '3/8"' },
  { re: /(\b8\s*mm)/, kgm: 0.395, label: "8 mm" },
  { re: /(1\/4|#\s*2\b|\b6\s*mm)/, kgm: 0.25, label: '1/4"' },
];

export interface Conversion {
  kgPerUnit: number | null;
  note: string;
}

/** Calcula cuántos kg representa 1 unidad del renglón. */
export function kgPerUnit(material: Material, unit: string, description: string, country: Country): Conversion {
  const desc = normalizeText(description);
  let spec = material.units[unit];

  // bolsas/sacos de cemento => tipo "bag"
  if (unit === "bls" && spec === undefined && material.units["bag"] !== undefined) spec = "bag";
  if ((unit === "var" || unit === "und") && material.units["bar"] !== undefined && spec === undefined) spec = "bar";

  if (spec === undefined) return { kgPerUnit: null, note: `Unidad "${unit}" no reconocida para ${material.name}` };
  if (typeof spec === "number") return { kgPerUnit: spec, note: "" };

  if (spec === "bag") {
    const m = desc.match(/(\d+(?:[.,]\d+)?)\s*kg/);
    if (m) {
      const kg = Number(m[1].replace(",", "."));
      if (kg > 0 && kg <= 60) return { kgPerUnit: kg, note: `Bolsa de ${kg} kg (indicado en la descripción)` };
    }
    return { kgPerUnit: country.cement_bag_kg, note: `Bolsa estándar de ${country.name}: ${country.cement_bag_kg} kg` };
  }

  if (spec === "bar") {
    const d = REBAR_KG_M.find((r) => r.re.test(desc));
    if (!d) return { kgPerUnit: null, note: "No se pudo identificar el diámetro de la varilla" };
    const lm = desc.match(/(\d+(?:[.,]\d+)?)\s*m\b(?!m)/);
    const length = lm ? Number(lm[1].replace(",", ".")) : country.rebar_length_m;
    return { kgPerUnit: d.kgm * length, note: `Varilla ${d.label} × ${length} m (${d.kgm} kg/m)` };
  }

  if (spec === "m2_thick") {
    const t = desc.match(/(\d+(?:[.,]\d+)?)\s*mm/);
    const mm = t ? Number(t[1].replace(",", ".")) : 6;
    return { kgPerUnit: 2.5 * mm, note: `Vidrio de ${mm} mm (2.5 kg/m² por mm)` };
  }
  return { kgPerUnit: null, note: "Conversión no disponible" };
}
