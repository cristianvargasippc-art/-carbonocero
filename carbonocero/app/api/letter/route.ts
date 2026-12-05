import { getCountry } from "@/lib/data";
import { analyze, type AnalyzeInput } from "@/lib/pipeline";
import { buildLetterPdf, type LetterMeta } from "@/lib/letter";
import { fxFor } from "@/lib/live/fx";

export const runtime = "nodejs";
// margen para recorrer la cadena de respaldo de IA (Gemini → NVIDIA → Claude)
export const maxDuration = 60;

/** Genera la carta PDF recalculando todo en el servidor (no se confía en cifras enviadas por el cliente). */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as AnalyzeInput & { meta: LetterMeta };
    const country = getCountry(body.country);
    const fx = await fxFor(country.currency);
    const { simulation, optimization } = analyze(body, fx.rate);
    if (!optimization.substitutions.some((s) => s.accepted)) throw new Error("Selecciona al menos una sustitución");
    const meta: LetterMeta = {
      projectName: (body.meta?.projectName || "Proyecto sin nombre").slice(0, 160),
      entity: (body.meta?.entity || "Entidad contratante").slice(0, 160),
      author: (body.meta?.author || "Responsable técnico").slice(0, 120),
    };
    const { pdf, usedAi } = await buildLetterPdf(country, meta, simulation, optimization);
    return new Response(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="carta_justificacion_tecnica.pdf"',
        "X-Letter-Ai": usedAi ? "1" : "0",
      },
    });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 422 });
  }
}
