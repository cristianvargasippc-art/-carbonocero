"use client";

import Link from "next/link";
import { CREW } from "@/lib/crew";

const WAYS = [
  { t: "Archivo", d: "CSV o Excel del expediente, con cualquier formato regional" },
  { t: "Google Sheets en vivo", d: "Se sincroniza cada 30 s mientras el equipo edita" },
  { t: "Texto o WhatsApp", d: "Un agente de IA convierte el pedido en metrados" },
  { t: "Estimar por m²", d: "Sin metrado: tipología, área y pisos" },
];

export default function Intro() {
  return (
    <>
      <section className="hero">
        <div>
          <div className="eyebrow">Agentes de IA para obra · Latinoamérica</div>
          <h2>Del presupuesto a una obra con <em>menos carbono</em>, con el plano y la carta técnica listos.</h2>
        </div>
        <p>Tres agentes leen tus metrados, ubican el carbono en el edificio y proponen materiales equivalentes con norma y costo. Tú decides qué se aplica; cada número dice de dónde sale.</p>
      </section>

      <section className="crew-cards" aria-label="Conoce al equipo">
        {CREW.map((a) => (
          <Link key={a.id} href={a.href} className="crew-card" style={{ ["--c" as string]: a.color }}>
            <span className="num">0{a.step}</span>
            <div className="eyebrow" style={{ color: a.color }}>{a.role}</div>
            <h2>{a.name}</h2>
            <p>{a.hello}</p>
            <span className="go">Ir a la etapa {a.step} →</span>
          </Link>
        ))}
      </section>

      <section className="card" style={{ marginTop: 16 }}>
        <div className="eyebrow">Datos siempre actualizados</div>
        <h2>Cuatro formas de alimentar a Metra, sin depender de un archivo</h2>
        <div className="ways">
          {WAYS.map((w) => <div key={w.t} className="way"><b>{w.t}</b><small>{w.d}</small></div>)}
        </div>
        <div className="row next">
          <Link className="btn" href="/jurado">Ficha para el jurado</Link>
          <Link className="btn primary" href="/extraer">Empezar con Metra →</Link>
        </div>
      </section>
    </>
  );
}
