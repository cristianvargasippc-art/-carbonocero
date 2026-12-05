import type { AgentId } from "./crew";
import type { FlowState } from "@/components/flow/FlowProvider";
import { nf, shortName, tco2 } from "./format";

export interface GuideLine {
  agent: AgentId | "crew";
  text: string;
  actions: { label: string; href: string; primary?: boolean }[];
}

const SRC: Record<string, string> = { sheets: "tu hoja de Google Sheets", texto: "tu texto", estimacion: "la estimación por m²" };
const s = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** Lo que dice el agente de la etapa, según el estado real del análisis. */
export function guideFor(stage: 0 | 1 | 2 | 3, f: FlowState): GuideLine {
  const d = f.data;
  if (stage === 0) {
    return {
      agent: "crew",
      text: "¡Hola! Somos Metra, Huella y Verdi. Tú nos das un presupuesto de obra; nosotros medimos los materiales, calculamos su carbono y proponemos cambios con norma y costo. Toca a cualquiera para conocerlo, o empieza con Metra.",
      actions: [{ label: "Empezar con Metra →", href: "/extraer", primary: true }],
    };
  }

  if (f.error) {
    return {
      agent: stage === 1 ? "metra" : stage === 2 ? "huella" : "verdi",
      text: `Uy, algo no salió: ${f.error}`,
      actions: stage === 1 ? [] : [{ label: "Volver con Metra", href: "/extraer" }],
    };
  }

  if (stage === 1) {
    if (f.busy) return { agent: "metra", text: "Leyendo… detecto las columnas, convierto unidades a kilos y reconozco cada material.", actions: [] };
    if (!d) {
      return {
        agent: "metra",
        text: `¡Hola, soy Metra! Elige el país (${f.c.name}: bolsa de cemento de ${nf(f.c.cement_bag_kg, 1)} kg, varilla de ${f.c.rebar_length_m} m) y dame tus datos como quieras: un CSV o Excel, una hoja de Google Sheets que sigo en vivo, un pedido de WhatsApp que yo ordeno, o solo el área y los pisos para estimar.`,
        actions: [],
      };
    }
    const n = d.items.length;
    const review = d.items.filter((i) => i.needsReview).length;
    const rules = d.items.filter((i) => i.method === "regla" || i.method === "manual").length;
    const reviewTxt = review
      ? ` ${review} ${s(review, "renglón necesita", "renglones necesitan")} tu ojo: ${s(review, "es el bloque ámbar", "son los bloques ámbar")}. Haz clic en ${s(review, "él", "ellos")} y corrige el material en la tabla, o ${s(review, "exclúyelo si no es material", "exclúyelos si no son material")}.`
      : " Todo quedó clasificado, sin pendientes.";
    return {
      agent: "metra",
      text: `Listo: leí ${n} renglones de ${SRC[d.provenance?.input.kind ?? ""] ?? d.fileName ?? "tu archivo"} y reconocí ${rules} con certeza. Cada bloque es un renglón; su altura crece con los kilos.${reviewTxt}`,
      actions: [{ label: "Pasarle el análisis a Huella →", href: "/simular", primary: true }],
    };
  }

  if (!d) {
    return {
      agent: stage === 2 ? "huella" : "verdi",
      text: "Todavía no tengo datos. Primero Metra tiene que leer un presupuesto.",
      actions: [{ label: "Ir con Metra →", href: "/extraer", primary: true }],
    };
  }
  const sim = d.simulation, opt = d.optimization;

  if (stage === 2) {
    if (f.busy) return { agent: "huella", text: "Recalculando la huella…", actions: [] };
    const top = sim.byMaterial.slice(0, 3).map((m) => shortName(m.name).toLowerCase());
    return {
      agent: "huella",
      text: `Tu obra incorpora ${tco2(sim.totalCo2Kg)} de CO₂e (de la extracción a la fábrica, A1–A3). Solo ${top.join(", ")} suman el ${nf(sim.paretoTop3Pct, 1)}%: las barras lila son los puntos críticos. Abajo dibujé el plano de tu ${d.project ? d.project.kind : "obra"} (${nf(d.project?.areaM2 ?? 0)} m²) con el carbono de estructura, muros y ventanas: ${nf(sim.totalCo2Kg / Math.max(1, d.project?.areaM2 ?? 1))} kgCO₂e por m².`,
      actions: [{ label: "Que Verdi lo optimice →", href: "/sustituir", primary: true }],
    };
  }

  if (f.busy?.startsWith("Redactando")) return { agent: "verdi", text: "Redactando la carta con las normas del país…", actions: [] };
  if (f.busy) return { agent: "verdi", text: "Recalculando el escenario…", actions: [] };
  if (!opt.substitutions.length) {
    return { agent: "verdi", text: "No tengo alternativas en el catálogo para los materiales de este presupuesto.", actions: [] };
  }
  const n = f.accepted.length;
  if (!n) {
    return { agent: "verdi", text: "Quitaste todas las sustituciones. Toca una barra lila para volver a aplicarla.", actions: [] };
  }
  const cost = opt.costDelta <= 0
    ? `y además ahorras ${f.money(Math.abs(opt.costDelta))}`
    : `con un costo extra de ${f.money(opt.costDelta)} (+${nf(opt.costDeltaPct, 2)}%)`;
  return {
    agent: "verdi",
    text: `Con ${n} ${s(n, "cambio", "cambios")} bajamos ${nf(opt.co2SavedPct, 1)}% (−${tco2(opt.co2SavedKg)}) ${cost}. Equivale a unos ${nf(opt.treeSeedlings10y)} árboles creciendo 10 años. Mira cómo el edificio se pone verde en el plano y la maqueta; toca las barras lila para sumar más. Cuando te guste, descarga la carta.`,
    actions: [{ label: "Ir a la carta ↓", href: "#carta", primary: true }],
  };
}
