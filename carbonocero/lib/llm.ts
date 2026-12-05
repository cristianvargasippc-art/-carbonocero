import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { MATERIALS } from "./data";

/**
 * Capa de IA con respaldo automático, SOLO en el servidor (las claves viven en .env y nunca llegan al navegador).
 *
 * Proveedores (se usan los que tengan clave), en el orden de LLM_ORDER (por defecto gemini → nvidia → claude):
 *  - gemini: Google AI Studio (GEMINI_API_KEY)
 *  - nvidia: NVIDIA NIM / build.nvidia.com, API compatible con OpenAI (NVIDIA_API_KEY)
 *  - claude: Anthropic (ANTHROPIC_API_KEY)
 *
 * Si un proveedor responde 429 (límite), 5xx, se demora o devuelve algo inválido, se pasa al siguiente y el que
 * falló queda en pausa unos segundos (más tiempo si fue un límite). Si todos fallan, quien llama sigue en modo
 * determinista. La IA nunca calcula CO₂ ni costos: solo clasifica, estructura texto y redacta.
 */
type ProviderId = "gemini" | "nvidia" | "claude";
type Effort = "low" | "medium" | "high";

const MODELS: Record<ProviderId, string> = {
  gemini: process.env.GEMINI_MODEL || "gemini-2.5-flash",
  nvidia: process.env.NVIDIA_MODEL || "nvidia/nemotron-3.5-lightning-30b-a3b",
  claude: process.env.ANTHROPIC_MODEL || "claude-haiku-5-5",
};
const KEYS: Record<ProviderId, string> = { gemini: "GEMINI_API_KEY", nvidia: "NVIDIA_API_KEY", claude: "ANTHROPIC_API_KEY" };
const LABEL: Record<ProviderId, string> = { gemini: "Gemini", nvidia: "NVIDIA", claude: "Claude" };
const TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS) || 20_000;

/** Error con información para decidir cuánto tiempo pausar al proveedor. */
class ProviderError extends Error {
  constructor(message: string, readonly status?: number) { super(message); }
}

// Pausa en memoria por proveedor (en Vercel dura lo que viva la instancia; suficiente para no insistir en ráfaga).
const pausedUntil = new Map<ProviderId, number>();
const lastUsed: { id: ProviderId | null } = { id: null };

function configured(): ProviderId[] {
  const order = (process.env.LLM_ORDER || "gemini,nvidia,claude")
    .split(",").map((s) => s.trim().toLowerCase())
    .filter((s): s is ProviderId => s === "gemini" || s === "nvidia" || s === "claude");
  return [...new Set(order)].filter((p) => Boolean(process.env[KEYS[p]]));
}

export function llmEnabled(): boolean {
  return configured().length > 0;
}

/** Nombre de la cadena configurada, p. ej. "Gemini → NVIDIA (respaldo)". */
export function llmName(): string {
  const c = configured();
  if (!c.length) return "Modo determinista (sin IA)";
  return c.length === 1 ? `${LABEL[c[0]]} (${MODELS[c[0]]})` : `${c.map((p) => LABEL[p]).join(" → ")} (respaldo automático)`;
}

/** Proveedor que respondió la última solicitud de esta instancia. */
export function llmLastUsed(): string | null {
  return lastUsed.id ? `${LABEL[lastUsed.id]} (${MODELS[lastUsed.id]})` : null;
}

/** Estado para /api/status y la ficha del jurado. */
export function llmStatus() {
  const now = Date.now();
  return configured().map((p) => ({
    provider: LABEL[p], model: MODELS[p],
    pausedSeconds: Math.max(0, Math.ceil(((pausedUntil.get(p) ?? 0) - now) / 1000)),
  }));
}

function pause(p: ProviderId, err: unknown) {
  const status = err instanceof ProviderError ? err.status : err instanceof Anthropic.APIError ? err.status : undefined;
  const ms = status === 429 ? 60_000 : status === 401 || status === 403 ? 10 * 60_000 : 15_000;
  pausedUntil.set(p, Date.now() + ms);
}

async function postJson(url: string, headers: Record<string, string>, body: unknown): Promise<unknown> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: ctrl.signal });
    if (!res.ok) throw new ProviderError(`HTTP ${res.status}`, res.status);
    return await res.json();
  } catch (e) {
    if (e instanceof ProviderError) throw e;
    throw new ProviderError(ctrl.signal.aborted ? "tiempo de espera agotado" : "error de red");
  } finally {
    clearTimeout(t);
  }
}

// ───────── Adaptadores ─────────
async function gemini(prompt: string, json: boolean): Promise<string> {
  const data = (await postJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODELS.gemini}:generateContent`,
    { "x-goog-api-key": process.env.GEMINI_API_KEY! },
    { contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, ...(json ? { responseMimeType: "application/json" } : {}) } },
  )) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  return data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
}

async function nvidia(prompt: string, json: boolean): Promise<string> {
  const data = (await postJson(
    `${process.env.NVIDIA_BASE_URL || "https://integrate.api.nvidia.com/v1"}/chat/completions`,
    { Authorization: `Bearer ${process.env.NVIDIA_API_KEY}` },
    {
      model: MODELS.nvidia,
      temperature: 0.2,
      max_tokens: 4096,
      // Los modelos actuales de NVIDIA NIM son "razonadores" por defecto y devuelven el texto
      // en reasoning_content con content=null salvo que se desactive el razonamiento explícitamente.
      chat_template_kwargs: { thinking: false },
      messages: [
        ...(json ? [{ role: "system", content: "Responde únicamente con un objeto JSON válido, sin texto adicional ni bloques de código." }] : []),
        { role: "user", content: prompt },
      ],
    },
  )) as { choices?: { message?: { content?: string | null; reasoning_content?: string } }[] };
  const msg = data.choices?.[0]?.message;
  return msg?.content ?? msg?.reasoning_content ?? "";
}

let _anthropic: Anthropic | null = null;
const anthropic = () => (_anthropic ??= new Anthropic({ timeout: TIMEOUT_MS, maxRetries: 0 }));

async function claudeJson<T extends z.ZodType>(prompt: string, schema: T, effort: Effort): Promise<z.infer<T>> {
  const res = await anthropic().messages.parse({
    model: MODELS.claude, max_tokens: 16000,
    output_config: { effort, format: zodOutputFormat(schema) },
    messages: [{ role: "user", content: prompt }],
  });
  if (res.stop_reason === "refusal" || !res.parsed_output) throw new ProviderError("Claude no devolvió un JSON válido");
  return res.parsed_output as z.infer<T>;
}

async function claudeText(prompt: string, effort: Effort): Promise<string> {
  const res = await anthropic().messages.create({
    model: MODELS.claude, max_tokens: 16000, output_config: { effort },
    messages: [{ role: "user", content: prompt }],
  });
  if (res.stop_reason === "refusal") throw new ProviderError("Claude declinó la solicitud");
  return res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
}

/** Extrae el primer objeto JSON de una respuesta (tolera ```json ... ``` y texto alrededor). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced ? fenced[1] : text).trim();
  try { return JSON.parse(body); } catch { /* sigue */ }
  const start = body.indexOf("{"), end = body.lastIndexOf("}");
  if (start >= 0 && end > start) return JSON.parse(body.slice(start, end + 1));
  throw new ProviderError("la respuesta no contiene JSON");
}

/** Recorre la cadena de proveedores hasta que uno responda algo válido. */
async function withFailover<R>(run: (p: ProviderId) => Promise<R>): Promise<R> {
  const chain = configured();
  if (!chain.length) throw new Error("No hay claves de IA configuradas");
  const now = Date.now();
  // primero los disponibles; si todos están en pausa, se intenta igual en orden (mejor que rendirse)
  const ready = chain.filter((p) => (pausedUntil.get(p) ?? 0) <= now);
  const attempts = ready.length ? ready : chain;
  const errors: string[] = [];
  for (const p of attempts) {
    try {
      const out = await run(p);
      lastUsed.id = p;
      pausedUntil.delete(p);
      return out;
    } catch (e) {
      pause(p, e);
      errors.push(`${LABEL[p]}: ${e instanceof Error ? e.message : "error"}`);
    }
  }
  throw new Error(`Todos los proveedores de IA fallaron (${errors.join("; ")})`);
}

async function askJson<T extends z.ZodType>(prompt: string, schema: T, effort: Effort): Promise<z.infer<T>> {
  return withFailover(async (p) => {
    if (p === "claude") return claudeJson(prompt, schema, effort);
    const text = p === "gemini" ? await gemini(prompt, true) : await nvidia(prompt, true);
    const parsed = schema.safeParse(extractJson(text));
    if (!parsed.success) throw new ProviderError("JSON con forma inesperada");
    return parsed.data;
  });
}

async function askText(prompt: string, effort: Effort): Promise<string> {
  return withFailover(async (p) => {
    const text = (p === "claude" ? await claudeText(prompt, effort) : p === "gemini" ? await gemini(prompt, false) : await nvidia(prompt, false)).trim();
    if (!text) throw new ProviderError("respuesta vacía");
    return text;
  });
}

// ───────── Tareas ─────────
export interface LlmMatch {
  index: number;
  material_id: string | null;
  confidence: number;
}

const MatchSchema = z.object({
  matches: z.array(z.object({ index: z.number(), material_id: z.string().nullable(), confidence: z.number() })),
});

/** Clasifica descripciones ambiguas contra el catálogo cerrado. Nunca inventa IDs. */
export async function llmClassify(rows: { index: number; description: string; unit: string }[]): Promise<LlmMatch[]> {
  if (!rows.length) return [];
  const ids = MATERIALS.map((m) => `- ${m.id}: ${m.name}`).join("\n");
  const prompt = `Eres un ingeniero de costos de construcción en Latinoamérica. Asigna cada renglón de presupuesto a UN material del catálogo, o null si no corresponde a ninguno (por ejemplo aditivos, mano de obra, equipos o materiales fuera del catálogo).
Catálogo (id: nombre):
${ids}

Renglones:
${rows.map((r) => `${r.index}. "${r.description}" [unidad: ${r.unit}]`).join("\n")}

Responde un objeto JSON {"matches": [{"index": number, "material_id": string|null, "confidence": number entre 0 y 1}]} con un elemento por renglón.`;
  const { matches } = await askJson(prompt, MatchSchema, "low");
  const valid = new Set(MATERIALS.map((m) => m.id));
  return matches.map((p) => ({
    index: p.index,
    material_id: p.material_id && valid.has(p.material_id) ? p.material_id : null,
    confidence: Math.max(0, Math.min(1, Number(p.confidence) || 0)),
  }));
}

const RowsSchema = z.object({
  rows: z.array(z.object({ description: z.string(), unit: z.string(), qty: z.number(), unit_price: z.number().nullable() })),
});

/** Convierte texto libre de obra en renglones estructurados. No asigna materiales: eso lo hace el Agente 1. */
export async function llmCaptureRows(text: string): Promise<{ description: string; unit: string; qty: number; unitPrice: number | null }[]> {
  const prompt = `Eres asistente de un ingeniero de costos en Latinoamérica. Del texto siguiente (pedido, nota de obra o mensaje), extrae SOLO los materiales de construcción con cantidad explícita.
Reglas: no inventes cantidades ni materiales; convierte toneladas a kg y millares a unidades; unidad en minúsculas (bls, kg, m3, m2, und, var, gln, p2, ml); unit_price solo si el texto lo dice, si no null; ignora mano de obra y equipos.
Texto:
"""${text}"""
Responde un objeto JSON {"rows": [{"description": string, "unit": string, "qty": number, "unit_price": number|null}]}.`;
  const { rows } = await askJson(prompt, RowsSchema, "low");
  return rows
    .map((r) => ({
      description: r.description.slice(0, 200).trim(),
      unit: r.unit.slice(0, 12).trim(),
      qty: Number(r.qty),
      unitPrice: r.unit_price === null || !Number.isFinite(r.unit_price) ? null : r.unit_price,
    }))
    .filter((r) => r.description && r.unit && Number.isFinite(r.qty) && r.qty > 0);
}

/** Redacta los párrafos de la carta. Los números se pasan ya calculados y se piden textuales. */
export async function llmLetterBody(facts: string): Promise<string> {
  const prompt = `Redacta en español formal (registro técnico de licitación pública latinoamericana) 3 párrafos breves para una carta de justificación técnica de sustitución de materiales.
Reglas: usa EXCLUSIVAMENTE las cifras y normas de los datos; no inventes cifras, normas, marcas ni certificaciones; no uses viñetas ni encabezados; no incluyas saludo ni firma. Devuelve solo los 3 párrafos.
Datos:
${facts}`;
  return askText(prompt, "medium");
}
