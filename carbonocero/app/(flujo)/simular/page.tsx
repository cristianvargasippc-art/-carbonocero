"use client";

import Link from "next/link";
import { nf, tco2 } from "@/lib/format";
import { useFlow } from "@/components/flow/FlowProvider";
import { PlanView } from "@/components/plan/PlanView";

export default function Simular() {
  const f = useFlow();
  const sim = f.data?.simulation;
  if (!sim) return null;

  return (
    <>
      <section className="kpis" aria-label="Indicadores">
        <div className="kpi"><div className="l">Carbono incorporado (A1–A3)</div><div className="v">{tco2(sim.totalCo2Kg)}</div><div className="d">CO₂e del presupuesto original</div></div>
        <div className="kpi hl"><div className="l">Concentración en 3 materiales</div><div className="v">{nf(sim.paretoTop3Pct, 1)}%</div><div className="d">del carbono total</div></div>
        <div className="kpi"><div className="l">Costo del presupuesto</div><div className="v">{f.money(sim.totalCost)}</div><div className="d">{f.c.currency} · renglones del archivo</div></div>
        <div className="kpi"><div className="l">Intensidad</div><div className="v">{nf(sim.intensityKgPerCurrency * 1000, 0)}</div><div className="d">kgCO₂e por cada 1 000 {f.c.currency}</div></div>
      </section>

      <PlanView defaultAfter={false} title="¿Dónde está el carbono en tu edificio?" />

      <section className="card">
        <h2>Trazabilidad de Huella: factor × kilos = CO₂e</h2>
        <div className="tscroll">
          <table>
            <thead><tr><th>Material</th><th className="n">kg</th><th className="n">kgCO₂e/kg</th><th className="n">t CO₂e</th><th className="n">% total</th><th>Fuente</th></tr></thead>
            <tbody>
              {sim.byMaterial.map((m) => (
                <tr key={m.materialId} className={sim.hotspots.includes(m.materialId) ? "hot" : ""}>
                  <td>{m.name}</td><td className="n">{nf(m.qtyKg)}</td><td className="n">{m.factor}</td>
                  <td className="n">{nf(m.co2Kg / 1000, 2)}</td><td className="n">{nf(m.sharePct, 1)}%</td><td className="muted">{m.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted">Factores A1–A3 de referencia para demostración; validar con las EPD de los proveedores antes de uso contractual.</p>
        <div className="row next">
          <Link className="btn" href="/extraer">← Volver con Metra</Link>
          <Link className="btn primary" href="/sustituir">Siguiente: Verdi propone cambios →</Link>
        </div>
      </section>
    </>
  );
}
