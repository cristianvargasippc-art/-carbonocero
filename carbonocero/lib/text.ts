/** Minúsculas, sin tildes, espacios simples. */
export function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[“”″]/g, '"')
    .replace(/[‘’′´]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Convierte números escritos al estilo latinoamericano.
 * "1.234,56" -> 1234.56 · "1,234.56" -> 1234.56 · "S/ 30.50" -> 30.5
 * Si hay un solo tipo de separador se usa el separador decimal del país.
 */
export function parseNumber(raw: unknown, decimal: "." | "," = "."): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  let s = String(raw).trim();
  if (!s) return null;
  s = s.replace(/[^\d.,\-]/g, "");
  if (!/\d/.test(s)) return null;
  const hasDot = s.includes(".");
  const hasComma = s.includes(",");
  if (hasDot && hasComma) {
    const dec = s.lastIndexOf(".") > s.lastIndexOf(",") ? "." : ",";
    const thou = dec === "." ? "," : ".";
    s = s.split(thou).join("").replace(dec, ".");
  } else if (hasDot || hasComma) {
    const sep = hasDot ? "." : ",";
    const parts = s.split(sep);
    if (parts.length > 2) {
      s = parts.join(""); // varios separadores iguales => miles
    } else if (sep === decimal) {
      s = s.replace(sep, ".");
    } else {
      // separador distinto al decimal del país: miles si hay exactamente 3 dígitos después
      s = parts[1].length === 3 ? parts.join("") : s.replace(sep, ".");
    }
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function round(n: number, d = 2): number {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}
