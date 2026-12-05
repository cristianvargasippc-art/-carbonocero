"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

interface Status {
  at: string;
  ai: { enabled: boolean; provider: string };
  fx: { live: boolean; asOf: string; source: string; rates: Record<string, number> };
  catalog: { materials: number; alternatives: number; countries: number; version: string };
}

const CRITERIA = [
  {
    k: "A", t: "Problema e impacto", pts: 25,
    body: [
      "Problema: en licitaciones y obras de Latinoamérica el carbono de los materiales no se mide, porque hacerlo a mano toma días y requiere un especialista.",
      "A quién sirve: ingenieros de costos, residentes de obra, proyectistas y entidades públicas que compran obra (por ejemplo, programas de infraestructura educativa).",
      "Qué cambia: en minutos se pasa de un presupuesto a una propuesta con −30 % de CO₂e, el costo recalculado y una carta técnica lista para el expediente.",
    ],
  },
  {
    k: "B", t: "Producto que funciona", pts: 25,
    body: [
      "Hace algo con los datos: avisa (renglones dudosos y nivel de kgCO₂e/m²), recomienda (las 3 sustituciones de mayor ahorro), automatiza (carta PDF con normas del país) y guía (agentes que explican cada paso).",
      "Se usa sin ayuda: 4 fuentes de entrada (archivo, Google Sheets en vivo, texto o WhatsApp, estimación por m²) y ejemplos de prueba con un clic.",
      "Probado: 44 pruebas unitarias y 15 de API, incluidos datos inválidos.",
    ],
  },
  {
    k: "C", t: "Uso de IA", pts: 15,
    body: [
      "Flujo de 3 agentes más un agente de captura. La IA (Gemini, con respaldo automático en NVIDIA NIM y Claude si hay límites) estructura el texto libre, clasifica los renglones ambiguos contra un catálogo cerrado y redacta la carta.",
      "La IA nunca calcula CO₂: el cálculo es determinista (kg × factor) y cada número muestra su fuente, así que se puede verificar.",
      "La decisión final es humana: la persona corrige materiales, elige qué sustituciones aplicar y ajusta la tipología, el área y los pisos del plano.",
    ],
  },
  {
    k: "D", t: "Viabilidad", pts: 10,
    body: [
      "Costo de operación muy bajo: Vercel Hobby, las capas gratuitas de Gemini y NVIDIA NIM (con respaldo automático entre ellas) y la API abierta de tipo de cambio. Funciona sin IA en modo determinista.",
      "Límites: los factores son de referencia (ICE, EU CBAM, EPD) y el plano es un esquema de anteproyecto. Los ratios por m² sirven para prefactibilidad.",
      "Para un piloto falta cargar las EPD de los proveedores locales, validar las normas con un especialista por país y conectar los precios oficiales de cada mercado.",
    ],
  },
  {
    k: "E", t: "Demo y presentación", pts: 25,
    body: [
      "Guion de 5 minutos: (1) Metra lee un pedido de WhatsApp, (2) Huella muestra el plano con el carbono por sistema, (3) Verdi sustituye y el edificio se pone verde, (4) se descarga la carta.",
      "Para responder al jurado: cada número tiene su procedencia en pantalla.",
    ],
  },
];

const AI_TABLE = [
  ["Captura de texto libre (pedidos, notas)", "Gemini → NVIDIA → Claude (JSON validado) · analizador determinista de respaldo", "La persona revisa cada renglón"],
  ["Clasificación de renglones ambiguos", "Reglas → similitud (Fuse.js) → IA con respaldo (catálogo cerrado)", "Confianza < 70 % ⇒ revisión obligatoria"],
  ["Cálculo de CO₂e y costo", "Código determinista (sin IA)", "Factor y fuente visibles por material"],
  ["Recomendación de sustituciones", "Reglas del catálogo de alternativas con norma", "La persona acepta o rechaza cada una"],
  ["Redacción de la carta técnica", "IA con respaldo, cifras precalculadas · plantilla de respaldo", "Prohibido inventar cifras o normas"],
  ["Plano y maqueta", "Generador paramétrico (sin IA)", "Tipología, área y pisos editables"],
  ["Guía conversacional (Metra, Huella, Verdi)", "Mensajes generados del estado real del análisis", "Explica de dónde sale cada resultado"],
];

export default function Jurado() {
  const [st, setSt] = useState<Status | null>(null);
  useEffect(() => { fetch("/api/status").then((r) => r.json()).then(setSt).catch(() => setSt(null)); }, []);

  return (
    <main className="wrap">
      <header className="top">
        <Link href="/" className="brand"><h1>Carbono<span>Cero</span> · EcoLicitación AI</h1></Link>
        <Link className="btn" href="/extraer">Probar la app →</Link>
      </header>

      <section className="hero-j">
        <div className="eyebrow">Ficha para el jurado · ConstruThon</div>
        <h2>Una solución con IA que <em>actúa</em>: bajo el carbono de una obra sin quitarle la decisión al profesional.</h2>
        <p className="muted">Alineada con el reto general (art. 2): previene emisiones evitables desde el presupuesto, explica de dónde sale cada resultado (2.3), usa solo datos de prueba o públicos (2.7) y no expone claves (7.5): la clave de IA vive solo en el servidor.</p>
      </section>

      <section className="status-row" aria-label="Estado en vivo">
        <div className={`st ${st?.fx.live ? "ok" : ""}`}><span>Tipo de cambio</span><b>{st ? (st.fx.live ? "● En vivo" : "Referencial") : "…"}</b><small>{st?.fx.source}</small></div>
        <div className={`st ${st?.ai.enabled ? "ok" : ""}`}><span>Motor IA</span><b>{st?.ai.provider ?? "…"}</b><small>{st?.ai.enabled ? "Clave configurada en servidor" : "Funciona sin IA (modo determinista)"}</small></div>
        <div className="st"><span>Catálogo</span><b>{st ? `${st.catalog.materials} materiales · ${st.catalog.alternatives} alternativas` : "…"}</b><small>{st?.catalog.version}</small></div>
        <div className="st"><span>Cobertura</span><b>{st?.catalog.countries ?? "…"} países</b><small>Monedas, bolsas, varillas y normas locales</small></div>
      </section>

      <section className="rubric">
        {CRITERIA.map((c) => (
          <article key={c.k} className="crit">
            <div className="ck"><span>{c.k}</span><small>{c.pts} pts</small></div>
            <div>
              <h3>{c.t}</h3>
              <ul>{c.body.map((b) => <li key={b}>{b}</li>)}</ul>
            </div>
          </article>
        ))}
      </section>

      <section className="card">
        <h2>Dónde se usa la IA y cómo se verifica (art. 7.3)</h2>
        <div className="tscroll">
          <table>
            <thead><tr><th>Tarea</th><th>Herramienta</th><th>Control humano / verificación</th></tr></thead>
            <tbody>{AI_TABLE.map((r) => <tr key={r[0]}><td>{r[0]}</td><td>{r[1]}</td><td>{r[2]}</td></tr>)}</tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h2>Datos y fuentes</h2>
        <ul className="plain">
          <li><b>Presupuestos de ejemplo:</b> elaborados para la demo (Perú, México, Chile, Colombia), sin información confidencial.</li>
          <li><b>Factores de emisión:</b> ICE v3 (Universidad de Bath), EU CBAM, Climatiq y EPD públicas; A1–A3, en kgCO₂e por kg.</li>
          <li><b>Tipo de cambio:</b> API abierta open.er-api.com, en caché de 6 h, con respaldo local si no responde.</li>
          <li><b>Datos vivos del cliente:</b> Google Sheets compartida como lector; se relee cada 30 s sin guardar nada en el servidor.</li>
          <li><b>Normas por país:</b> NTP, NMX, NTC, NCh, IRAM, INEN y NB; ASTM de respaldo. Deben validarse con un especialista local.</li>
        </ul>
      </section>
    </main>
  );
}
