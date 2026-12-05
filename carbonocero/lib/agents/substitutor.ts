import { ALTERNATIVES, getMaterial, normFor, type Country } from "../data";
import { round } from "../text";
import type { Simulation } from "./simulator";

export interface Substitution {
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  toSource: string;
  co2BeforeKg: number;
  co2AfterKg: number;
  co2SavedKg: number;
  co2SavedPct: number;
  costBefore: number;
  costAfter: number;
  costDelta: number;
  norm: string;
  rationale: string;
  rank: number; // posición del material en el ranking de CO2
  recommended: boolean;
  accepted: boolean;
}

export interface Optimization {
  substitutions: Substitution[];
  scenarioCo2Kg: number;
  scenarioCost: number;
  co2SavedKg: number;
  co2SavedPct: number;
  costDelta: number;
  costDeltaPct: number;
  /** Equivalencia ilustrativa (US EPA): un plantón de árbol urbano crecido 10 años secuestra ≈ 60 kgCO2. */
  treeSeedlings10y: number;
}

const MAX_RECOMMENDED = 3;

/**
 * AGENTE 3 · Negociador y sustitutor.
 * Recorre el ranking de CO2 y propone alternativas para los mayores emisores con sustituto disponible.
 * `accepted` permite al usuario activar/desactivar sustituciones; por defecto se aplican las recomendadas.
 */
export function optimize(sim: Simulation, country: Country, accepted?: string[]): Optimization {
  const subs: Substitution[] = [];
  sim.byMaterial.forEach((mt, idx) => {
    const alt = ALTERNATIVES.find((a) => a.from === mt.materialId);
    if (!alt) return;
    const to = getMaterial(alt.to)!;
    const co2After = mt.qtyKg * alt.mass_ratio * to.factor;
    const costAfter = mt.cost * (1 + alt.cost_delta_pct / 100);
    subs.push({
      fromId: mt.materialId,
      fromName: mt.name,
      toId: to.id,
      toName: to.name,
      toSource: to.source,
      co2BeforeKg: mt.co2Kg,
      co2AfterKg: round(co2After, 1),
      co2SavedKg: round(mt.co2Kg - co2After, 1),
      co2SavedPct: mt.co2Kg ? round(((mt.co2Kg - co2After) / mt.co2Kg) * 100, 1) : 0,
      costBefore: mt.cost,
      costAfter: round(costAfter, 2),
      costDelta: round(costAfter - mt.cost, 2),
      norm: normFor(country, alt.norm_key),
      rationale: alt.rationale,
      rank: idx + 1,
      recommended: false,
      accepted: false,
    });
  });

  // Recomendadas: las 3 de mayor ahorro absoluto que efectivamente reducen CO2.
  [...subs]
    .filter((s) => s.co2SavedKg > 0)
    .sort((a, b) => b.co2SavedKg - a.co2SavedKg)
    .slice(0, MAX_RECOMMENDED)
    .forEach((s) => (s.recommended = true));
  for (const s of subs) s.accepted = accepted ? accepted.includes(s.fromId) : s.recommended;
  subs.sort((a, b) => b.co2SavedKg - a.co2SavedKg);

  const chosen = subs.filter((s) => s.accepted);
  const co2Saved = chosen.reduce((s, x) => s + x.co2SavedKg, 0);
  const costDelta = chosen.reduce((s, x) => s + x.costDelta, 0);
  return {
    substitutions: subs,
    scenarioCo2Kg: round(sim.totalCo2Kg - co2Saved, 1),
    scenarioCost: round(sim.totalCost + costDelta, 2),
    co2SavedKg: round(co2Saved, 1),
    co2SavedPct: sim.totalCo2Kg ? round((co2Saved / sim.totalCo2Kg) * 100, 1) : 0,
    costDelta: round(costDelta, 2),
    costDeltaPct: sim.totalCost ? round((costDelta / sim.totalCost) * 100, 2) : 0,
    treeSeedlings10y: Math.round(co2Saved / 60),
  };
}
