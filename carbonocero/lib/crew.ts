/** El equipo: tres agentes con personalidad propia, uno por etapa y ruta. */
export type AgentId = "metra" | "huella" | "verdi";
export type Shape = "brick" | "drop" | "bean";

export interface CrewAgent {
  id: AgentId;
  step: 1 | 2 | 3;
  name: string;
  role: string;
  verb: string;
  href: string;
  color: string;
  shape: Shape;
  hello: string;
}

export const CREW: CrewAgent[] = [
  {
    id: "metra", step: 1, name: "Metra", role: "Agente 1 · Extractor", verb: "Extrae metrados",
    href: "/extraer", color: "#f5b82e", shape: "brick",
    hello: "Soy Metra, la del casco. Leo tu presupuesto renglón por renglón y convierto bolsas, varillas y m³ en kilos de material.",
  },
  {
    id: "huella", step: 2, name: "Huella", role: "Agente 2 · Simulador", verb: "Mide CO₂ y costo",
    href: "/simular", color: "#9b7cf6", shape: "drop",
    hello: "Soy Huella. Multiplico cada kilo por su factor de emisión y te muestro dónde se concentra el carbono. Nada de adivinar: todo es trazable.",
  },
  {
    id: "verdi", step: 3, name: "Verdi", role: "Agente 3 · Sustituidor", verb: "Sustituye y justifica",
    href: "/sustituir", color: "#43c26b", shape: "bean",
    hello: "Soy Verdi. Cambio los materiales más contaminantes por alternativas reales con norma, recalculo el costo y te escribo la carta técnica.",
  },
];

export const agentById = (id: AgentId) => CREW.find((a) => a.id === id)!;

export function stageFromPath(path: string): 0 | 1 | 2 | 3 {
  const a = CREW.find((x) => path.startsWith(x.href));
  return a ? a.step : 0;
}
