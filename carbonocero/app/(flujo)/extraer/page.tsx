"use client";

import Link from "next/link";
import { useState } from "react";
import { COUNTRIES, MATERIALS } from "@/lib/data";
import { nf } from "@/lib/format";
import { KIND_LABEL, type ProjectKind } from "@/lib/project";
import { DEMOS, useFlow } from "@/components/flow/FlowProvider";
import { Provenance } from "@/components/flow/Provenance";

type Src = "archivo" | "sheets" | "texto" | "estimacion";
const TABS: { id: Src; label: string; sub: string }[] = [
  { id: "archivo", label: "Archivo", sub: "CSV / Excel" },
  { id: "sheets", label: "Google Sheets", sub: "en vivo" },
  { id: "texto", label: "Texto o WhatsApp", sub: "agente IA" },
  { id: "estimacion", label: "Estimar por m²", sub: "sin metrado" },
];

const SAMPLE_TEXT = `Pedido para la obra del colegio, semana 49:
- 180 bolsas de cemento tipo I
- fierro corrugado 1/2": 2.4 toneladas
- 22 m3 de concreto premezclado f'c 210
- ladrillo king kong 18 huecos: 6 millares
- 12 m3 arena gruesa
- 9 m3 piedra chancada 1/2
- 35 galones de pintura látex
Mano de obra: 4 operarios (no es material)`;

export default function Extraer() {
  const f = useFlow();
  const [src, setSrc] = useState<Src>(f.data?.provenance?.input.kind ?? "archivo");
  const [drag, setDrag] = useState(false);
  const [text, setText] = useState("");
  const [params, setParams] = useState({ kind: "vivienda" as ProjectKind, areaM2: 120, floors: 2 });
  const d = f.data;
  const review = d?.items.filter((i) => i.needsReview).length ?? 0;
  const busy = !!f.busy;

  return (
    <>
      <section className="card">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
          <label className="f">
            País del proyecto
            <select value={f.country} onChange={(e) => f.setCountry(e.target.value)} aria-label="País">
              {COUNTRIES.map((x) => (
                <option key={x.code} value={x.code}>{x.name} ({x.currency}) · bolsa {x.cement_bag_kg} kg</option>
              ))}
            </select>
          </label>
          <label className="f" style={{ flex: "1 1 260px" }}>
            Nombre del proyecto (ayuda a deducir la tipología)
            <input type="text" value={f.meta.projectName} placeholder="Ej.: Vivienda de 2 pisos en Arequipa"
              onChange={(e) => f.setMeta({ ...f.meta, projectName: e.target.value })} />
          </label>
        </div>

        <div className="src-tabs" role="tablist" aria-label="Fuente de datos">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={src === t.id} className={src === t.id ? "on" : ""} onClick={() => setSrc(t.id)}>
              <b>{t.label}</b><small>{t.sub}</small>
            </button>
          ))}
        </div>

        {src === "archivo" && (
          <>
            <div
              className={`drop ${drag ? "on" : ""}`}
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); const file = e.dataTransfer.files[0]; if (file) f.upload(file); }}
            >
              Arrastra tu presupuesto (CSV o XLSX con columnas Descripción, Unidad, Cantidad y Precio) o{" "}
              <label className="link">
                elige un archivo
                <input type="file" accept=".csv,.xlsx" hidden onChange={(e) => { const file = e.target.files?.[0]; if (file) f.upload(file); e.target.value = ""; }} />
              </label>
            </div>
            <div className="row" style={{ marginTop: 12 }}>
              <span className="muted">Ejemplos con datos de prueba:</span>
              {DEMOS.map((x, i) => (
                <button key={x.file} onClick={() => f.loadDemo(i)} disabled={busy}>{x.label}</button>
              ))}
            </div>
          </>
        )}

        {src === "sheets" && (
          <div className="src-panel">
            <p className="muted">El equipo de costos sigue trabajando en su hoja; Metra la relee sin descargar nada. Compártela como <b>«Cualquier persona con el enlace · Lector»</b> y pega el enlace. Columnas: Descripción, Unidad, Cantidad y (opcional) Precio.</p>
            <div className="row">
              <input type="text" className="grow" placeholder="https://docs.google.com/spreadsheets/d/…/edit#gid=0" value={f.sheetUrl}
                onChange={(e) => f.setSheetUrl(e.target.value)} aria-label="Enlace de Google Sheets" />
              <button className="primary" onClick={() => f.syncSheet()} disabled={busy || !f.sheetUrl}>Sincronizar ahora</button>
            </div>
            <label className="chk" style={{ marginTop: 10 }}>
              <input type="checkbox" checked={f.autoSync} onChange={(e) => f.setAutoSync(e.target.checked)} disabled={!f.sheetUrl} />
              Sincronización automática cada 30 s (mantiene tus sustituciones elegidas y avisa qué cambió)
            </label>
            {d?.syncDelta && (
              <p className={`delta ${d.syncDelta.co2Kg > 0 ? "up" : "down"}`} role="status">
                Última sincronización {new Date(d.syncDelta.at).toLocaleTimeString("es")} · {d.syncDelta.rows >= 0 ? "+" : ""}{d.syncDelta.rows} renglones ·{" "}
                {d.syncDelta.co2Kg >= 0 ? "+" : ""}{nf(d.syncDelta.co2Kg / 1000, 2)} t CO₂e frente a la versión anterior
              </p>
            )}
          </div>
        )}

        {src === "texto" && (
          <div className="src-panel">
            <p className="muted">Pega un pedido de WhatsApp, una nota de obra o un correo. El agente de captura extrae material, unidad y cantidad (convierte toneladas y millares) y Metra los clasifica. Tú revisas antes de seguir.</p>
            <textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder="120 bolsas de cemento tipo I&#10;fierro 1/2: 2 toneladas&#10;ladrillo king kong: 5 millares" aria-label="Texto con materiales" />
            <div className="row" style={{ marginTop: 10 }}>
              <button className="primary" onClick={() => f.captureText(text)} disabled={busy || text.trim().length < 5}>Estructurar con el agente</button>
              <button onClick={() => setText(SAMPLE_TEXT)} disabled={busy}>Usar un ejemplo</button>
              {d?.provider && <span className="muted">Motor: {d.provider}</span>}
            </div>
          </div>
        )}

        {src === "estimacion" && (
          <div className="src-panel">
            <p className="muted">¿Aún no hay metrado? Metra estima las cantidades con ratios referenciales por m² según la tipología. Sirve para decidir materiales en la etapa de idea; luego reemplázalo por el metrado real.</p>
            <div className="row">
              <label className="f">Tipología
                <select value={params.kind} onChange={(e) => setParams({ ...params, kind: e.target.value as ProjectKind })}>
                  {(Object.keys(KIND_LABEL) as ProjectKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
                </select>
              </label>
              <label className="f">Área techada total (m²)
                <input type="number" min={20} max={50000} value={params.areaM2} onChange={(e) => setParams({ ...params, areaM2: Number(e.target.value) })} />
              </label>
              <label className="f">Pisos
                <input type="number" min={1} max={30} value={params.floors} onChange={(e) => setParams({ ...params, floors: Number(e.target.value) })} />
              </label>
              <button className="primary" onClick={() => f.estimate(params)} disabled={busy}>Estimar metrado</button>
            </div>
          </div>
        )}

        {f.error && <p className="err" role="alert">{f.error}</p>}
        {!!d?.warnings?.length && <ul className="warns">{d.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
      </section>

      {d && <Provenance />}

      {d && (
        <section className="card">
          <h2>Renglones leídos por Metra {review > 0 && <span className="badge warn">{review} por revisar</span>}</h2>
          <p className="muted" style={{ marginTop: -6 }}>Tú tienes la última palabra: cambia el material de cualquier renglón o exclúyelo; todo se recalcula al instante.</p>
          <div className="tscroll">
            <table>
              <thead>
                <tr><th>Fila</th><th>Descripción</th><th className="n">Cantidad</th><th>Material asignado</th><th className="n">kg</th><th className="n">kgCO₂e</th><th>Método</th></tr>
              </thead>
              <tbody>
                {d.items.map((it) => {
                  const m = MATERIALS.find((x) => x.id === it.materialId);
                  return (
                    <tr key={it.row} id={`row-${it.row}`} className={it.needsReview ? "review" : ""}>
                      <td>{it.row}</td>
                      <td>{it.description}<div className="muted">{it.note}</div></td>
                      <td className="n">{nf(it.qty, 2)} {it.unitRaw}</td>
                      <td>
                        <select value={it.materialId ?? ""} onChange={(e) => f.setMaterial(it.row, e.target.value)} disabled={busy} aria-label={`Material fila ${it.row}`} style={{ maxWidth: 240 }}>
                          <option value="">— Excluir del cálculo —</option>
                          {MATERIALS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                        </select>
                      </td>
                      <td className="n">{it.qtyKg !== null ? nf(it.qtyKg) : "—"}</td>
                      <td className="n">{m && it.qtyKg !== null ? nf(it.qtyKg * m.factor) : "—"}</td>
                      <td><span className={`badge ${it.method === "regla" || it.method === "manual" ? "ok" : it.needsReview ? "warn" : ""}`}>{it.method}{it.method !== "manual" ? ` ${nf(it.confidence * 100)}%` : ""}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="row next"><Link className="btn primary" href="/simular">Siguiente: Huella mide el CO₂ →</Link></div>
        </section>
      )}
    </>
  );
}
