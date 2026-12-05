import { getCountry, getMaterial } from "./data";
import { resolveItem, type LineItem } from "./agents/extractor";
import { simulate, type Simulation } from "./agents/simulator";
import { optimize, type Optimization } from "./agents/substitutor";

export interface AnalyzeInput {
  country: string;
  items: LineItem[];
  accepted?: string[];
}

export interface AnalyzeResult {
  items: LineItem[];
  simulation: Simulation;
  optimization: Optimization;
}

/** Valida renglones que vienen del cliente (posibles correcciones manuales) y corre Agentes 2 y 3. */
export function analyze(input: AnalyzeInput, fxRate?: number): AnalyzeResult {
  const base = getCountry(input.country);
  // Tipo de cambio en vivo (solo afecta renglones sin precio en el presupuesto)
  const country = fxRate && fxRate > 0 ? { ...base, usd_fx: fxRate } : base;
  if (!Array.isArray(input.items) || !input.items.length) throw new Error("No hay renglones para analizar");
  const items = input.items.map((raw) => {
    const qty = Number(raw.qty);
    if (!Number.isFinite(qty) || qty < 0) throw new Error(`Cantidad inválida en fila ${raw.row}`);
    const materialId = raw.materialId && getMaterial(raw.materialId) ? raw.materialId : null;
    return resolveItem({ ...raw, qty, materialId }, country);
  });
  const simulation = simulate(items, country);
  const optimization = optimize(simulation, country, input.accepted);
  return { items, simulation, optimization };
}
