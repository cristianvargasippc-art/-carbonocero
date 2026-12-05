import { getMaterial, type Country } from "../data";
import { round } from "../text";
import type { LineItem } from "./extractor";

export interface MaterialTotal {
  materialId: string;
  name: string;
  category: string;
  factor: number;
  source: string;
  qtyKg: number;
  co2Kg: number;
  cost: number;
  costEstimated: boolean;
  sharePct: number;
}

export interface Simulation {
  country: string;
  currency: string;
  totalCo2Kg: number;
  totalCost: number;
  intensityKgPerCurrency: number; // kgCO2e por unidad monetaria
  byMaterial: MaterialTotal[];
  hotspots: string[]; // top-3 materialIds por CO2
  paretoTop3Pct: number;
  excludedRows: number[]; // filas sin material/unidad: no entran al cálculo
  excludedCost: number;
}

/** Costo de un renglón: el del presupuesto o, si falta, el precio de referencia convertido. */
export function itemCost(item: LineItem, country: Country): { cost: number; estimated: boolean } {
  if (item.total !== null) return { cost: item.total, estimated: false };
  const m = item.materialId ? getMaterial(item.materialId) : undefined;
  if (m && item.qtyKg !== null) return { cost: round(item.qtyKg * m.price_usd_kg * country.usd_fx, 2), estimated: true };
  return { cost: 0, estimated: true };
}

/** AGENTE 2 · Simulación ambiental y de costos. 100% determinista, sin IA. */
export function simulate(items: LineItem[], country: Country): Simulation {
  const agg = new Map<string, MaterialTotal>();
  const excludedRows: number[] = [];
  let excludedCost = 0;

  for (const it of items) {
    const m = it.materialId ? getMaterial(it.materialId) : undefined;
    const { cost, estimated } = itemCost(it, country);
    if (!m || it.qtyKg === null) {
      excludedRows.push(it.row);
      excludedCost += cost;
      continue;
    }
    const cur = agg.get(m.id) ?? {
      materialId: m.id, name: m.name, category: m.category, factor: m.factor, source: m.source,
      qtyKg: 0, co2Kg: 0, cost: 0, costEstimated: false, sharePct: 0,
    };
    cur.qtyKg += it.qtyKg;
    cur.co2Kg += it.qtyKg * m.factor;
    cur.cost += cost;
    cur.costEstimated ||= estimated;
    agg.set(m.id, cur);
  }

  const byMaterial = [...agg.values()].sort((a, b) => b.co2Kg - a.co2Kg);
  const totalCo2Kg = byMaterial.reduce((s, m) => s + m.co2Kg, 0);
  const totalCost = byMaterial.reduce((s, m) => s + m.cost, 0) + excludedCost;
  for (const m of byMaterial) {
    m.sharePct = totalCo2Kg ? round((m.co2Kg / totalCo2Kg) * 100, 1) : 0;
    m.qtyKg = round(m.qtyKg, 1);
    m.co2Kg = round(m.co2Kg, 1);
    m.cost = round(m.cost, 2);
  }
  const hotspots = byMaterial.slice(0, 3).map((m) => m.materialId);
  const top3 = byMaterial.slice(0, 3).reduce((s, m) => s + m.co2Kg, 0);

  return {
    country: country.code,
    currency: country.currency,
    totalCo2Kg: round(totalCo2Kg, 1),
    totalCost: round(totalCost, 2),
    intensityKgPerCurrency: totalCost ? round(totalCo2Kg / totalCost, 4) : 0,
    byMaterial,
    hotspots,
    paretoTop3Pct: totalCo2Kg ? round((top3 / totalCo2Kg) * 100, 1) : 0,
    excludedRows,
    excludedCost: round(excludedCost, 2),
  };
}
