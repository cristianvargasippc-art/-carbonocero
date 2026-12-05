import { NextResponse } from "next/server";
import { getFx } from "@/lib/live/fx";
import { llmEnabled, llmName, llmStatus } from "@/lib/llm";
import { MATERIALS, ALTERNATIVES, COUNTRIES } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Estado de las fuentes de datos: lo que el jurado (o un piloto) necesita para verificar frescura y límites. */
export async function GET() {
  const fx = await getFx();
  return NextResponse.json({
    at: new Date().toISOString(),
    ai: { enabled: llmEnabled(), provider: llmName(), chain: llmStatus() },
    fx: { live: fx.live, asOf: fx.asOf, source: fx.source, rates: fx.rates },
    catalog: { materials: MATERIALS.length, alternatives: ALTERNATIVES.length, countries: COUNTRIES.length, version: "v1 · dic-2026" },
  });
}
