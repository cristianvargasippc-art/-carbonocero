import catalogJson from "@/data/catalog.json";
import countriesJson from "@/data/countries.json";

export type UnitSpec = number | "bag" | "bar" | "m2_thick";

export interface Material {
  id: string;
  name: string;
  category: string;
  factor: number; // kgCO2e por kg
  source: string;
  match: { all?: string[]; any?: string[]; none?: string[] };
  aliases: string[];
  units: Record<string, UnitSpec>;
  price_usd_kg: number;
}

export interface Alternative {
  from: string;
  to: string;
  mass_ratio: number;
  cost_delta_pct: number;
  norm_key: string;
  rationale: string;
}

export interface Country {
  code: string;
  name: string;
  currency: string;
  symbol: string;
  usd_fx: number;
  decimal: "." | ",";
  cement_bag_kg: number;
  rebar_length_m: number;
  city: string;
  norms: Record<string, string>;
  programs: string;
}

export const MATERIALS: Material[] = catalogJson.materials as unknown as Material[];
export const ALTERNATIVES: Alternative[] = catalogJson.alternatives as unknown as Alternative[];
export const DEFAULT_NORMS: Record<string, string> = countriesJson.default.norms;
export const DEFAULT_CERTS: string = countriesJson.default.certifications;

const rawCountries = countriesJson.countries as unknown as Record<string, Omit<Country, "code">>;
export const COUNTRIES: Country[] = Object.entries(rawCountries).map(([code, c]) => ({ code, ...c }));

export function getCountry(code: string): Country {
  const c = COUNTRIES.find((x) => x.code === code.toUpperCase());
  if (!c) throw new Error(`País no soportado: ${code}`);
  return c;
}

export function getMaterial(id: string): Material | undefined {
  return MATERIALS.find((m) => m.id === id);
}

export function normFor(country: Country, key: string): string {
  return country.norms[key] ?? DEFAULT_NORMS[key] ?? "Norma técnica local aplicable / EPD del proveedor";
}
