import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { DEFAULT_CERTS, type Country } from "./data";
import type { Simulation } from "./agents/simulator";
import type { Optimization } from "./agents/substitutor";
import { llmEnabled, llmLetterBody } from "./llm";

export interface LetterMeta {
  projectName: string;
  entity: string;
  author: string;
  date?: string;
}

const fmtNum = (n: number, d = 0) =>
  n.toLocaleString("es-PE", { minimumFractionDigits: d, maximumFractionDigits: d });
export const fmtMoney = (n: number, c: Country) => `${c.symbol} ${fmtNum(n, 2)}`;
const fmtT = (kg: number) => `${fmtNum(kg / 1000, 1)} tCO2e`;

/** Helvetica estándar solo admite WinAnsi: reemplazamos símbolos fuera de ese juego. */
export function pdfSafe(s: string): string {
  return s
    .replace(/≈/g, "aprox. ")
    .replace(/≥/g, ">=")
    .replace(/≤/g, "<=")
    .replace(/[₂]/g, "2")
    .replace(/₲/g, "PYG ")
    .replace(/₡/g, "CRC ")
    .replace(/[^\x00-\xFF–—‘’“”•€]/g, "");
}

export function letterFacts(country: Country, meta: LetterMeta, sim: Simulation, opt: Optimization): string {
  const chosen = opt.substitutions.filter((s) => s.accepted);
  const lines = [
    `Proyecto: ${meta.projectName} (${country.name})`,
    `Entidad destinataria: ${meta.entity}`,
    `Carbono incorporado del presupuesto original (A1-A3): ${fmtT(sim.totalCo2Kg)}; costo del presupuesto analizado: ${fmtMoney(sim.totalCost, country)}`,
    `Los 3 materiales de mayor impacto concentran el ${fmtNum(sim.paretoTop3Pct, 1)}% de las emisiones.`,
    `Escenario optimizado: ${fmtT(opt.scenarioCo2Kg)} (reducción de ${fmtT(opt.co2SavedKg)}, ${fmtNum(opt.co2SavedPct, 1)}%).`,
    `Variación de costo: ${opt.costDelta <= 0 ? "ahorro" : "incremento"} de ${fmtMoney(Math.abs(opt.costDelta), country)} (${fmtNum(opt.costDeltaPct, 2)}%).`,
    ...chosen.map(
      (s) =>
        `Sustitución: ${s.fromName} -> ${s.toName}; reduce ${fmtT(s.co2SavedKg)} (${fmtNum(s.co2SavedPct, 1)}%); costo ${s.costDelta <= 0 ? "-" : "+"}${fmtMoney(Math.abs(s.costDelta), country)}; norma: ${s.norm}; justificación: ${s.rationale}`,
    ),
    `Marcos de referencia: ${country.programs}; ${DEFAULT_CERTS}`,
  ];
  return lines.join("\n");
}

export function templateBody(country: Country, meta: LetterMeta, sim: Simulation, opt: Optimization): string {
  const chosen = opt.substitutions.filter((s) => s.accepted);
  const pl = chosen.length !== 1;
  const costTxt =
    opt.costDelta <= 0
      ? `${pl ? "generan" : "genera"} además un ahorro de ${fmtMoney(Math.abs(opt.costDelta), country)} (${fmtNum(Math.abs(opt.costDeltaPct), 2)}% del presupuesto analizado)`
      : `${pl ? "implican" : "implica"} un incremento acotado de ${fmtMoney(opt.costDelta, country)} (${fmtNum(opt.costDeltaPct, 2)}% del presupuesto analizado)`;
  const subsTxt = pl
    ? `${chosen.length} sustituciones técnicamente equivalentes que reducen`
    : "una sustitución técnicamente equivalente que reduce";
  return [
    `Por medio de la presente, sometemos a su consideración la propuesta de sustitución de materiales para el proyecto "${meta.projectName}". El análisis del presupuesto original estima un carbono incorporado de ${fmtT(sim.totalCo2Kg)} (etapas A1-A3, cuna a puerta), del cual el ${fmtNum(sim.paretoTop3Pct, 1)}% se concentra en tres materiales.`,
    `Proponemos ${subsTxt} las emisiones a ${fmtT(opt.scenarioCo2Kg)}, es decir ${fmtT(opt.co2SavedKg)} menos (${fmtNum(opt.co2SavedPct, 1)}%), y que ${costTxt}. Cada alternativa mantiene las prestaciones de diseño y se ampara en la normativa indicada en el cuadro adjunto.`,
    `La propuesta contribuye a los requisitos ambientales de financiamiento y certificación aplicables (${country.programs}; ${DEFAULT_CERTS}). Quedamos a disposición para presentar las fichas técnicas, las Declaraciones Ambientales de Producto (EPD) de los proveedores y los ensayos de control de calidad que la entidad requiera.`,
  ].join("\n\n");
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const test = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(test, size) > width && line) {
        out.push(line);
        line = word;
      } else line = test;
    }
    out.push(line);
  }
  return out;
}

/** Genera la carta de justificación técnica en PDF. */
export async function buildLetterPdf(
  country: Country, meta: LetterMeta, sim: Simulation, opt: Optimization,
): Promise<{ pdf: Uint8Array; usedAi: boolean }> {
  let body = templateBody(country, meta, sim, opt);
  let usedAi = false;
  if (llmEnabled()) {
    try {
      body = await llmLetterBody(letterFacts(country, meta, sim, opt));
      usedAi = true;
    } catch {
      /* se mantiene la plantilla */
    }
  }

  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const M = 48, W = 595.28 - M * 2;
  let page: PDFPage = doc.addPage([595.28, 841.89]);
  let y = 841.89 - M;
  const green = rgb(0.06, 0.45, 0.3);

  const ensure = (h: number) => {
    if (y - h < M) {
      page = doc.addPage([595.28, 841.89]);
      y = 841.89 - M;
    }
  };
  const text = (s: string, opts: { size?: number; f?: PDFFont; color?: ReturnType<typeof rgb>; gap?: number } = {}) => {
    const size = opts.size ?? 10.5, f = opts.f ?? font;
    for (const ln of wrap(pdfSafe(s), f, size, W)) {
      ensure(size + 4);
      page.drawText(ln, { x: M, y, size, font: f, color: opts.color ?? rgb(0.1, 0.1, 0.1) });
      y -= size + 4;
    }
    y -= opts.gap ?? 6;
  };

  const date = meta.date ?? new Date().toLocaleDateString("es-PE", { day: "numeric", month: "long", year: "numeric" });
  text("CarbonoCero · EcoLicitación AI", { size: 9, f: bold, color: green, gap: 2 });
  text(`${country.city}, ${date}`, { gap: 14 });
  text("Señores:", { gap: 0 });
  text(meta.entity, { f: bold, gap: 12 });
  text(`Asunto: Justificación técnica de sustitución de materiales de menor huella de carbono – ${meta.projectName}`, { f: bold, gap: 12 });
  text("De nuestra consideración:", { gap: 8 });
  for (const p of body.split(/\n\s*\n/)) text(p.trim(), { gap: 8 });

  // Cuadro de sustituciones
  const chosen = opt.substitutions.filter((s) => s.accepted);
  text("Cuadro de sustituciones propuestas", { f: bold, size: 11, color: green, gap: 4 });
  for (const s of chosen) {
    text(`• ${s.fromName}  ->  ${s.toName}`, { f: bold, size: 9.5, gap: 1 });
    text(
      `   Reducción: ${fmtT(s.co2SavedKg)} (${fmtNum(s.co2SavedPct, 1)}%) · Costo: ${fmtMoney(s.costBefore, country)} -> ${fmtMoney(s.costAfter, country)} · Norma: ${s.norm}`,
      { size: 9, gap: 1 },
    );
    text(`   ${s.rationale}`, { size: 9, color: rgb(0.35, 0.35, 0.35), gap: 6 });
  }
  text(
    `Resumen: ${fmtT(sim.totalCo2Kg)} -> ${fmtT(opt.scenarioCo2Kg)} (-${fmtNum(opt.co2SavedPct, 1)}%) · Costo: ${fmtMoney(sim.totalCost, country)} -> ${fmtMoney(opt.scenarioCost, country)}`,
    { f: bold, size: 10, gap: 12 },
  );
  ensure(95); // el cierre (saludo, firma y nota) nunca se separa entre páginas
  text("Atentamente,", { gap: 18 });
  text(meta.author, { f: bold, gap: 8 });
  text(
    "Nota metodológica: factores de emisión A1-A3 de referencia (ICE v3 / EU CBAM / EPD) en kgCO2e por kg de material; deben validarse con las EPD de los proveedores adjudicados. Los costos provienen del presupuesto del cliente; las variaciones son estimaciones referenciales.",
    { size: 7.5, color: rgb(0.45, 0.45, 0.45) },
  );

  return { pdf: await doc.save(), usedAi };
}
