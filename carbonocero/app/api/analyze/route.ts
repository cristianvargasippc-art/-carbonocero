import { NextResponse } from "next/server";
import type { AnalyzeInput } from "@/lib/pipeline";
import { reanalyze } from "@/lib/ingest";

export const runtime = "nodejs";

/** Recalcula Agentes 2 y 3 tras correcciones manuales o cambios en las sustituciones aceptadas. */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as AnalyzeInput;
    return NextResponse.json(await reanalyze(body));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 422 });
  }
}
