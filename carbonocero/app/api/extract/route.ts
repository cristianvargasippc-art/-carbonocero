import { NextResponse } from "next/server";
import { readTable } from "@/lib/parse";
import { ingestTable } from "@/lib/ingest";

export const runtime = "nodejs";
// margen para recorrer la cadena de respaldo de IA (Gemini → NVIDIA → Claude)
export const maxDuration = 60;
const MAX_BYTES = 5 * 1024 * 1024;

/** Fuente 1 · Archivo CSV/XLSX → Agente 1 (+ Agentes 2 y 3 sobre el resultado inicial). */
export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    const countryCode = String(form.get("country") ?? "PE");
    const hint = String(form.get("hint") ?? "").slice(0, 200);
    if (!(file instanceof File)) return NextResponse.json({ error: "Adjunta un archivo CSV o XLSX" }, { status: 400 });
    if (file.size > MAX_BYTES) return NextResponse.json({ error: "El archivo supera 5 MB" }, { status: 413 });
    const table = await readTable(file.name, await file.arrayBuffer());
    const out = await ingestTable(table, countryCode, { kind: "archivo", label: file.name, at: new Date().toISOString() }, hint);
    return NextResponse.json(out);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 422 });
  }
}
