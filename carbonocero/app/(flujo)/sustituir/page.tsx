"use client";

import Link from "next/link";
import { nf, tco2 } from "@/lib/format";
import { useFlow } from "@/components/flow/FlowProvider";
import { PlanView } from "@/components/plan/PlanView";

export default function Sustituir() {
  const f = useFlow();
  const d = f.data;
  if (!d) return null;
  const { simulation: sim, optimization: opt } = d;
  const meta = f.meta;

  return (
    <>
      <section className="kpis" aria-label="Indicadores">
        <div className="kpi"><div className="l">Antes → después</div><div className="v">{tco2(sim.totalCo2Kg)} → {tco2(opt.scenarioCo2Kg)}</div><div className="d">CO₂e A1–A3</div></div>
        <div className="kpi hl"><div className="l">Reducción</div><div className="v">−{nf(opt.co2SavedPct, 1)}%</div><div className="d">−{tco2(opt.co2SavedKg)} · ≈ {nf(opt.treeSeedlings10y)} árboles en 10 años</div></div>
        <div className={`kpi ${opt.costDelta <= 0 ? "hl" : ""}`}><div className="l">Impacto en costo</div><div className="v">{opt.costDelta <= 0 ? "−" : "+"}{f.money(Math.abs(opt.costDelta))}</div><div className="d">{nf(opt.costDeltaPct, 2)}% del presupuesto</div></div>
        <div className="kpi"><div className="l">Sustituciones activas</div><div className="v">{f.accepted.length} / {opt.substitutions.length}</div><div className="d">toca barras o tarjetas</div></div>
      </section>

      <section className="card">
        <h2>Sustituciones de Verdi</h2>
        {opt.substitutions.length === 0 && <p className="muted">No hay alternativas en el catálogo para los materiales de este presupuesto.</p>}
        <div className="subs-grid">
          {opt.substitutions.map((s) => (
            <label key={s.fromId} className={`sub-card ${s.accepted ? "on" : ""}`}>
              <input type="checkbox" checked={s.accepted} onChange={() => f.toggleSub(s.fromId)} disabled={!!f.busy} aria-label={`Aplicar ${s.toName}`} />
              <div>
                <div className="t">{s.toName}</div>
                <div className="m">en lugar de {s.fromName} · #{s.rank} en emisiones{s.recommended ? " · recomendada" : ""}</div>
                <div className="m">Costo {s.costDelta <= 0 ? "−" : "+"}{f.money(Math.abs(s.costDelta))} · {s.norm}</div>
              </div>
              <div className="big">−{tco2(s.co2SavedKg)}<div className="m" style={{ fontWeight: 400 }}>−{nf(s.co2SavedPct, 0)}%</div></div>
            </label>
          ))}
        </div>
      </section>

      <PlanView defaultAfter={true} title="Tu edificio con los materiales de Verdi" />

      <section className="card" id="carta">
        <h2>Carta de justificación técnica</h2>
        <div className="row">
          <label className="f" style={{ flex: "2 1 260px" }}>Proyecto<input type="text" value={meta.projectName} onChange={(e) => f.setMeta({ ...meta, projectName: e.target.value })} /></label>
          <label className="f" style={{ flex: "2 1 260px" }}>Entidad destinataria<input type="text" value={meta.entity} onChange={(e) => f.setMeta({ ...meta, entity: e.target.value })} /></label>
          <label className="f" style={{ flex: "1 1 200px" }}>Firma<input type="text" value={meta.author} onChange={(e) => f.setMeta({ ...meta, author: e.target.value })} /></label>
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <button className="primary" onClick={f.downloadLetter} disabled={!!f.busy || f.accepted.length === 0}>Descargar carta en PDF</button>
          <span className="muted">Incluye {f.accepted.length} {f.accepted.length === 1 ? "sustitución" : "sustituciones"}, normas de {f.c.name} y nota metodológica.</span>
        </div>
        {f.error && <p className="err" role="alert">{f.error}</p>}
        <div className="row next"><Link className="btn" href="/simular">← Volver con Huella</Link></div>
      </section>
    </>
  );
}
