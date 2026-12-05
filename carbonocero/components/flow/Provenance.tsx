"use client";

import { useFlow } from "./FlowProvider";
import { nf } from "@/lib/format";

const KIND: Record<string, string> = { archivo: "Archivo", sheets: "Google Sheets en vivo", texto: "Texto capturado", estimacion: "Estimación paramétrica" };

/** Procedencia y frescura de los datos: de dónde sale cada número y cuándo se obtuvo. */
export function Provenance() {
  const { data } = useFlow();
  const p = data?.provenance;
  if (!p) return null;
  const t = (iso: string) => new Date(iso).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" });
  return (
    <section className="prov" aria-label="Procedencia de los datos">
      <div><span>Entrada</span><b>{KIND[p.input.kind]}</b><small>{p.input.label} · {t(p.input.at)}{p.input.detail && p.input.kind === "texto" ? ` · ${p.input.detail}` : ""}</small></div>
      <div><span>Tipo de cambio</span><b className={p.fx.live ? "live" : ""}>{p.fx.live ? "● En vivo" : "Referencial"} · 1 USD = {nf(p.fx.rate, 2)} {p.fx.currency}</b><small>{p.fx.source} · {t(p.fx.asOf)}</small></div>
      <div><span>Factores de emisión</span><b>A1–A3 trazables</b><small>{p.factors}</small></div>
      <div><span>Motor IA</span><b>{data.provider}</b><small>La IA nunca calcula CO₂: solo clasifica dudas y redacta</small></div>
    </section>
  );
}
