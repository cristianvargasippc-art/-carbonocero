import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Claves ficticias: fetch está simulado, no sale ninguna solicitud real.
const ENV = { GEMINI_API_KEY: "test-gemini", NVIDIA_API_KEY: "test-nvidia", ANTHROPIC_API_KEY: "", LLM_ORDER: "gemini,nvidia,claude" };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const nvidiaOk = (content: string) => json(200, { choices: [{ message: { content } }] });

describe("Cadena de respaldo de IA", () => {
  beforeEach(() => {
    vi.resetModules();
    for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("si Gemini llega a su límite (429), responde NVIDIA y Gemini queda en pausa", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      calls.push(url.includes("googleapis") ? "gemini" : "nvidia");
      return url.includes("googleapis")
        ? json(429, { error: "quota" })
        : nvidiaOk('```json\n{"rows":[{"description":"cemento tipo I","unit":"bls","qty":180,"unit_price":null}]}\n```');
    }));
    const llm = await import("@/lib/llm");
    expect(llm.llmName()).toBe("Gemini → NVIDIA (respaldo automático)");

    const rows = await llm.llmCaptureRows("180 bolsas de cemento tipo I");
    expect(rows).toEqual([{ description: "cemento tipo I", unit: "bls", qty: 180, unitPrice: null }]);
    expect(llm.llmLastUsed()).toMatch(/^NVIDIA/);
    expect(calls).toEqual(["gemini", "nvidia"]);
    expect(llm.llmStatus().find((s) => s.provider === "Gemini")!.pausedSeconds).toBeGreaterThan(30);

    // segunda solicitud: Gemini sigue en pausa, va directo a NVIDIA
    await llm.llmCaptureRows("2 toneladas de fierro");
    expect(calls).toEqual(["gemini", "nvidia", "nvidia"]);
  });

  it("si todos fallan, lanza un error para que la app siga en modo determinista", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(503, {})));
    const llm = await import("@/lib/llm");
    await expect(llm.llmCaptureRows("120 bolsas de cemento")).rejects.toThrow(/Todos los proveedores/);
  });

  it("un JSON con forma inesperada también pasa al siguiente proveedor", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      url.includes("googleapis")
        ? json(200, { candidates: [{ content: { parts: [{ text: '{"filas": []}' }] } }] })
        : nvidiaOk('{"matches":[{"index":0,"material_id":"acero_corrugado","confidence":0.9}]}'),
    ));
    const llm = await import("@/lib/llm");
    const m = await llm.llmClassify([{ index: 0, description: "fierro 1/2", unit: "kg" }]);
    expect(m[0]).toMatchObject({ material_id: "acero_corrugado" });
    expect(llm.llmLastUsed()).toMatch(/^NVIDIA/);
  });

  it("sin claves no hay IA", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("NVIDIA_API_KEY", "");
    const llm = await import("@/lib/llm");
    expect(llm.llmEnabled()).toBe(false);
    expect(llm.llmName()).toBe("Modo determinista (sin IA)");
  });
});
