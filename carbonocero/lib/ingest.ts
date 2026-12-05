import { getCountry } from "./data";
import { extractTable, type LineItem } from "./agents/extractor";
import { analyze, type AnalyzeResult } from "./pipeline";
import { llmName } from "./llm";
import { fxFor } from "./live/fx";
import { estimateTable, inferProject, validateParams, KIND_LABEL, type EstimateParams, type ProjectInfo } from "./project";
import type { RawTable } from "./parse";

/** Procedencia de cada dato, para que la persona pueda verificar de dónde sale cada resultado. */
export interface Provenance {
  input: { kind: "archivo" | "sheets" | "texto" | "estimacion"; label: string; at: string; detail?: string };
  fx: { currency: string; rate: number; asOf: string; source: string; live: boolean };
  factors: string;
}

export type IngestPayload = AnalyzeResult & {
  warnings: string[];
  provider: string;
  fileName: string;
  project: ProjectInfo;
  provenance: Provenance;
};

export async function ingestTable(
  table: RawTable,
  countryCode: string,
  input: Provenance["input"],
  hint: string,
  project?: ProjectInfo,
): Promise<IngestPayload> {
  const country = getCountry(countryCode);
  const [ext, fx] = await Promise.all([extractTable(table, country), fxFor(country.currency)]);
  const result = analyze({ country: country.code, items: ext.items }, fx.rate);
  return {
    ...result,
    warnings: ext.warnings,
    provider: llmName(),
    fileName: input.label,
    project: project ?? inferProject(result.items, `${hint} ${input.label}`),
    provenance: {
      input,
      fx: { currency: country.currency, ...fx },
      factors: "Catálogo CarbonoCero v1 (ICE v3, EU CBAM, Climatiq, EPD) · A1–A3",
    },
  };
}

export async function ingestEstimate(raw: EstimateParams, countryCode: string): Promise<IngestPayload> {
  const p = validateParams(raw);
  const project: ProjectInfo = {
    ...p, source: "parametros",
    note: `Metrado paramétrico de prefactibilidad: ratios referenciales por m² de ${KIND_LABEL[p.kind].toLowerCase()}.`,
  };
  const out = await ingestTable(estimateTable(p), countryCode,
    { kind: "estimacion", label: `${KIND_LABEL[p.kind]} · ${p.areaM2} m² · ${p.floors} piso(s)`, at: new Date().toISOString() }, "", project);
  out.warnings.unshift("Estimación paramétrica: úsala para comparar alternativas temprano; reemplázala por el metrado real del expediente.");
  return out;
}

/** Recalcula con correcciones del usuario, conservando proyecto y procedencia, con tipo de cambio vigente. */
export async function reanalyze(body: { country: string; items: LineItem[]; accepted?: string[] }) {
  const country = getCountry(body.country);
  const fx = await fxFor(country.currency);
  return { ...analyze(body, fx.rate), fx: { currency: country.currency, ...fx } };
}
