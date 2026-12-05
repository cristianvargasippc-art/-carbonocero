"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { buildPlan } from "@/lib/plan";
import { elementGroups, intensity, type GroupId } from "@/lib/elements";
import { KIND_LABEL, type ProjectKind } from "@/lib/project";
import { nf } from "@/lib/format";
import { useFlow } from "@/components/flow/FlowProvider";
import { Blueprint } from "./Blueprint";

const Massing = dynamic(() => import("@/components/three/Massing"), {
  ssr: false,
  loading: () => <div className="stage-loading">Levantando la maqueta…</div>,
});

/**
 * Plano y maqueta generados según el resultado: tipología, área y pisos (editables por la persona),
 * con el carbono pintado por sistema constructivo, antes y después de las sustituciones.
 */
export function PlanView({ defaultAfter, title }: { defaultAfter: boolean; title: string }) {
  const f = useFlow();
  const d = f.data!;
  const project = d.project;
  const [view, setView] = useState<"2d" | "3d">("2d");
  const [after, setAfter] = useState(defaultAfter);
  const [explode, setExplode] = useState(false);
  const [levelIdx, setLevelIdx] = useState(0);
  const [focus, setFocus] = useState<GroupId | null>(null);

  const plan = useMemo(() => buildPlan(project), [project]);
  const groups = useMemo(() => elementGroups(d.simulation, d.optimization), [d.simulation, d.optimization]);
  const level = plan.levels[Math.min(levelIdx, plan.levels.length - 1)];
  const total = after ? d.optimization.scenarioCo2Kg : d.simulation.totalCo2Kg;
  const area = plan.floorArea * plan.floors;
  const it = intensity(total, area);
  const itBefore = intensity(d.simulation.totalCo2Kg, area);
  const maxG = Math.max(...groups.map((g) => g.co2Before), 1);

  const edit = (patch: Partial<typeof project>) => f.setProject({ ...project, ...patch, source: project.source, note: "Ajustado por la persona usuaria." });

  return (
    <section className="card plan-card">
      <div className="plan-head">
        <div>
          <div className="eyebrow">Lámina A-01 · generada desde el presupuesto</div>
          <h2>{title}</h2>
          <p className="muted">{KIND_LABEL[project.kind]} · {plan.floors} piso(s) · {nf(area)} m² techados · planta {nf(plan.width, 1)} × {nf(plan.depth, 1)} m. {project.note}</p>
        </div>
        <div className="seg" role="tablist" aria-label="Vista">
          <button role="tab" aria-selected={view === "2d"} className={view === "2d" ? "on" : ""} onClick={() => setView("2d")}>Planta 2D</button>
          <button role="tab" aria-selected={view === "3d"} className={view === "3d" ? "on" : ""} onClick={() => setView("3d")}>Maqueta 3D</button>
        </div>
      </div>

      <div className="plan-controls">
        <label className="f">Tipología
          <select value={project.kind} onChange={(e) => edit({ kind: e.target.value as ProjectKind })}>
            {(Object.keys(KIND_LABEL) as ProjectKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </select>
        </label>
        <label className="f">Área techada (m²)
          <input type="number" min={30} max={50000} value={Math.round(project.areaM2)} onChange={(e) => Number(e.target.value) >= 30 && edit({ areaM2: Number(e.target.value) })} />
        </label>
        <label className="f">Pisos
          <input type="number" min={1} max={30} value={project.floors} onChange={(e) => Number(e.target.value) >= 1 && edit({ floors: Math.min(30, Number(e.target.value)) })} />
        </label>
        {plan.levels.length > 1 && view === "2d" && (
          <label className="f">Planta
            <select value={levelIdx} onChange={(e) => setLevelIdx(Number(e.target.value))}>
              {plan.levels.map((l, i) => <option key={l.label} value={i}>{l.label}</option>)}
            </select>
          </label>
        )}
        <div className="seg scen" role="group" aria-label="Escenario">
          <button className={!after ? "on" : ""} onClick={() => setAfter(false)}>Original</button>
          <button className={after ? "on green" : ""} onClick={() => setAfter(true)}>Optimizado</button>
        </div>
        {view === "3d" && <label className="chk"><input type="checkbox" checked={explode} onChange={(e) => setExplode(e.target.checked)} /> Separar pisos</label>}
      </div>

      <div className="plan-body">
        <div className="plan-canvas">
          {view === "2d"
            ? <Blueprint plan={plan} level={level} groups={groups} after={after} focus={focus} co2PerM2={total / area} co2PerM2Before={itBefore.value} />
            : <div className="massing"><Massing plan={plan} groups={groups} after={after} explode={explode} levelIndex={-1} /></div>}
        </div>

        <aside className="plan-side">
          <div className={`gauge ${it.tone}`}>
            <div className="l">Carbono incorporado por m²</div>
            <div className="v">{nf(it.value)} <small>kgCO₂e/m²</small></div>
            <div className="bar"><span style={{ left: `${Math.min(100, (it.value / 700) * 100)}%` }} /><em style={{ left: `${Math.min(100, (itBefore.value / 700) * 100)}%` }} /></div>
            <div className="scale"><span>0</span><span>250</span><span>450</span><span>700+</span></div>
            <div className="d">Nivel <b>{it.label}</b> frente a rangos referenciales A1–A3 de edificaciones de concreto armado.{after && itBefore.value !== it.value ? ` Antes: ${nf(itBefore.value)}.` : ""}</div>
          </div>

          <div className="legend">
            {groups.map((g) => {
              const v = after ? g.co2After : g.co2Before;
              return (
                <button key={g.id} className={`lg ${focus === g.id ? "on" : ""}`} onMouseEnter={() => setFocus(g.id)} onMouseLeave={() => setFocus(null)}
                  onFocus={() => setFocus(g.id)} onBlur={() => setFocus(null)}>
                  <i style={{ background: after ? g.colorAfter : g.color }} />
                  <span className="t">{g.label}<small>{after ? g.materialAfter : g.material}</small></span>
                  <span className="n">{nf(v / 1000, 1)} t{after && g.changed && <small className="down">−{nf((1 - g.co2After / g.co2Before) * 100, 0)}%</small>}</span>
                  <span className="meter"><span style={{ width: `${(v / maxG) * 100}%`, background: after ? g.colorAfter : g.color }} /></span>
                </button>
              );
            })}
          </div>

          <div className="stamp">
            <div><span>Proyecto</span><b>{f.meta.projectName || KIND_LABEL[project.kind]}</b></div>
            <div><span>Escenario</span><b>{after ? "Optimizado (Verdi)" : "Original"}</b></div>
            <div><span>CO₂e total</span><b>{nf(total / 1000, 1)} t</b></div>
            <div><span>Muros</span><b>{nf(plan.wallLengthTotal)} m lineales</b></div>
            <div><span>Fuente</span><b>{d.provenance?.input.label ?? d.fileName}</b></div>
            <p>Esquema de anteproyecto generado automáticamente para ubicar el carbono; no reemplaza el plano del proyectista.</p>
          </div>
        </aside>
      </div>
    </section>
  );
}
