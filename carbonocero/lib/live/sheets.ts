/**
 * Fuente en vivo: una hoja de Google Sheets compartida "cualquiera con el enlace" o publicada.
 * El equipo de presupuestos edita la hoja y CarbonoCero la vuelve a leer (botón o sincronización automática),
 * sin descargar ni subir archivos. Solo se permite el dominio de Google Sheets (evita SSRF).
 */
const MAX_BYTES = 2 * 1024 * 1024;

export function toCsvExportUrl(input: string): string {
  let url: URL;
  try { url = new URL(input.trim()); } catch { throw new Error("Pega el enlace completo de la hoja de Google Sheets"); }
  if (url.protocol !== "https:" || url.hostname !== "docs.google.com") {
    throw new Error("Solo se aceptan enlaces de Google Sheets (https://docs.google.com/spreadsheets/…)");
  }
  const pub = url.pathname.match(/^\/spreadsheets\/d\/e\/([\w-]+)/);
  const gid = url.searchParams.get("gid") ?? url.hash.match(/gid=(\d+)/)?.[1] ?? "0";
  if (pub) return `https://docs.google.com/spreadsheets/d/e/${pub[1]}/pub?output=csv&gid=${gid}`;
  const id = url.pathname.match(/^\/spreadsheets\/d\/([\w-]+)/)?.[1];
  if (!id) throw new Error("No reconozco el enlace: debe ser de una hoja de Google Sheets");
  return `https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${gid}`;
}

export async function fetchSheetCsv(input: string): Promise<{ data: ArrayBuffer; fetchedAt: string; url: string }> {
  const url = toCsvExportUrl(input);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: "no-store", redirect: "follow" });
    const finalHost = new URL(res.url || url).hostname;
    if (!/(^|\.)google(usercontent)?\.com$/.test(finalHost)) throw new Error("Redirección inesperada fuera de Google");
    if (!res.ok) throw new Error(res.status === 401 || res.status === 403 || res.status === 404
      ? "La hoja no es pública: en Google Sheets usa Compartir → «Cualquier persona con el enlace» (lector)"
      : `Google Sheets respondió HTTP ${res.status}`);
    const type = res.headers.get("content-type") ?? "";
    if (type.includes("text/html")) throw new Error("La hoja no es pública: en Google Sheets usa Compartir → «Cualquier persona con el enlace» (lector)");
    const data = await res.arrayBuffer();
    if (data.byteLength > MAX_BYTES) throw new Error("La hoja supera 2 MB");
    return { data, fetchedAt: new Date().toISOString(), url };
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new Error("Google Sheets no respondió a tiempo");
    throw e;
  } finally {
    clearTimeout(t);
  }
}
