import { NextResponse } from "next/server";
import { getCountry } from "@/lib/data";
import { readTable } from "@/lib/parse";
import { fetchSheetCsv } from "@/lib/live/sheets";
import { captureFromText } from "@/lib/capture";
import { ingestEstimate, ingestTable } from "@/lib/ingest";
import type { EstimateParams } from "@/lib/project";

export const runtime = "nodejs";
// margen para recorrer la cadena de respaldo de IA (Gemini → NVIDIA → Claude)
export const maxDuration = 60;

type Body =
  | { source: "sheets"; country: string; url: string; hint?: string }
  | { source: "texto"; country: string; text: string; hint?: string }
  | { source: "estimacion"; country: string; params: EstimateParams };

/**
 * Fuentes sin archivo:
 *  - sheets: hoja de Google Sheets viva (se vuelve a leer en cada sincronización)
 *  - texto: agente de captura (Claude, Gemini o analizador determinista) sobre texto libre
 *  - estimacion: metrado paramétrico por tipología, área y pisos
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Body;
    const now = new Date().toISOString();
    if (body.source === "sheets") {
      const sheet = await fetchSheetCsv(String(body.url ?? ""));
      const table = await readTable("hoja.csv", sheet.data);
      return NextResponse.json(await ingestTable(table, body.country,
        { kind: "sheets", label: "Google Sheets (en vivo)", at: sheet.fetchedAt, detail: sheet.url }, body.hint ?? ""));
    }
    if (body.source === "texto") {
      const text = String(body.text ?? "");
      if (text.trim().length < 5) throw new Error("Escribe o pega el texto con los materiales");
      const country = getCountry(body.country);
      const cap = await captureFromText(text, country.decimal as "." | ",");
      const out = await ingestTable(cap.table, body.country,
        { kind: "texto", label: `Texto capturado (${cap.rows} renglones)`, at: now, detail: cap.method }, `${body.hint ?? ""} ${text.slice(0, 300)}`);
      out.warnings.unshift(`Agente de captura: ${cap.method}. Revisa cada renglón antes de continuar.`);
      return NextResponse.json(out);
    }
    if (body.source === "estimacion") {
      return NextResponse.json(await ingestEstimate(body.params, body.country));
    }
    return NextResponse.json({ error: "Fuente no soportada" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 422 });
  }
}
