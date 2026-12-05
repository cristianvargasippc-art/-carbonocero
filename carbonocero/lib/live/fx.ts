import { COUNTRIES } from "../data";

/**
 * Tipo de cambio en vivo (API pública y gratuita, sin clave: open.er-api.com).
 * Caché en memoria de 6 h; si la API no responde se usa el valor de referencia de countries.json.
 */
export interface FxSnapshot {
  rates: Record<string, number>; // moneda -> unidades por 1 USD
  asOf: string; // ISO
  source: string;
  live: boolean;
}

const TTL_MS = 6 * 60 * 60 * 1000;
let cache: { at: number; snap: FxSnapshot } | null = null;

function fallback(): FxSnapshot {
  return {
    rates: Object.fromEntries(COUNTRIES.map((c) => [c.currency, c.usd_fx])),
    asOf: "2026-12-01T00:00:00.000Z",
    source: "Referencia local (countries.json)",
    live: false,
  };
}

export async function getFx(): Promise<FxSnapshot> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.snap;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 4000);
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", { signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const j = (await res.json()) as { result?: string; rates?: Record<string, number>; time_last_update_unix?: number };
    if (j.result !== "success" || !j.rates) throw new Error("respuesta inválida");
    const base = fallback();
    const rates: Record<string, number> = {};
    for (const cur of Object.keys(base.rates)) {
      const r = j.rates[cur];
      rates[cur] = typeof r === "number" && r > 0 ? r : base.rates[cur];
    }
    const snap: FxSnapshot = {
      rates,
      asOf: new Date((j.time_last_update_unix ?? Date.now() / 1000) * 1000).toISOString(),
      source: "open.er-api.com (ExchangeRate-API, datos abiertos)",
      live: true,
    };
    cache = { at: Date.now(), snap };
    return snap;
  } catch {
    const snap = fallback();
    cache = { at: Date.now() - TTL_MS + 5 * 60 * 1000, snap }; // reintenta en 5 min
    return snap;
  } finally {
    clearTimeout(t);
  }
}

export async function fxFor(currency: string): Promise<{ rate: number; asOf: string; source: string; live: boolean }> {
  const s = await getFx();
  return { rate: s.rates[currency] ?? 1, asOf: s.asOf, source: s.source, live: s.live };
}
