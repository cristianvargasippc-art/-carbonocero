import { describe, expect, it, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { getCountry, MATERIALS, ALTERNATIVES, COUNTRIES, getMaterial } from "@/lib/data";
import { parseNumber } from "@/lib/text";
import { kgPerUnit, normalizeUnit } from "@/lib/units";
import { extract, matchMaterial, type LineItem } from "@/lib/agents/extractor";
import { analyze } from "@/lib/pipeline";
import { buildLetterPdf, pdfSafe } from "@/lib/letter";

const demo = (f: string) => {
  const buf = readFileSync(path.join(__dirname, "..", "public", "demo", f));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
};

describe("datos de referencia", () => {
  it("cada material tiene factor positivo y fuente", () => {
    for (const m of MATERIALS) {
      expect(m.factor, m.id).toBeGreaterThan(0);
      expect(m.source.length, m.id).toBeGreaterThan(10);
    }
  });
  it("cada alternativa apunta a materiales existentes y reduce el factor efectivo", () => {
    for (const a of ALTERNATIVES) {
      const from = getMaterial(a.from)!, to = getMaterial(a.to)!;
      expect(from && to, `${a.from}->${a.to}`).toBeTruthy();
      expect(to.factor * a.mass_ratio).toBeLessThan(from.factor);
    }
  });
  it("cubre al menos 12 países de Latinoamérica con bolsa de cemento válida", () => {
    expect(COUNTRIES.length).toBeGreaterThanOrEqual(12);
    for (const c of COUNTRIES) expect([25, 42.5, 50]).toContain(c.cement_bag_kg);
  });
});

describe("parseNumber (formatos latinoamericanos)", () => {
  it.each([
    ["1.234,56", ",", 1234.56],
    ["1,234.56", ".", 1234.56],
    ["S/ 30.50", ".", 30.5],
    ["39.187.500", ",", 39187500],
    ["412,5", ",", 412.5],
    ["2.150", ",", 2150],
    ["2,150", ".", 2150],
    ["12.5", ",", 12.5],
    ["", ".", null],
    ["abc", ".", null],
  ] as const)("%s (decimal %s) -> %s", (raw, dec, expected) => {
    expect(parseNumber(raw, dec)).toBe(expected);
  });
});

describe("unidades y conversiones por país", () => {
  const cemento = getMaterial("cemento_tipo_i")!;
  const acero = getMaterial("acero_corrugado")!;
  it("normaliza sinónimos", () => {
    expect(normalizeUnit("Bls.")).toBe("bls");
    expect(normalizeUnit("saco")).toBe("bls");
    expect(normalizeUnit("PZA")).toBe("und");
    expect(normalizeUnit("m³")).toBe("m3");
    expect(normalizeUnit("Tn")).toBe("t");
  });
  it("bolsa de cemento depende del país", () => {
    expect(kgPerUnit(cemento, "bls", "Cemento gris", getCountry("PE")).kgPerUnit).toBe(42.5);
    expect(kgPerUnit(cemento, "bls", "Cemento gris", getCountry("MX")).kgPerUnit).toBe(50);
    expect(kgPerUnit(cemento, "bls", "Cemento gris", getCountry("CL")).kgPerUnit).toBe(25);
  });
  it("el peso indicado en la descripción gana al estándar del país", () => {
    expect(kgPerUnit(cemento, "bls", "Cemento tipo I bolsa 42.5 kg", getCountry("MX")).kgPerUnit).toBe(42.5);
  });
  it("varilla según diámetro y largo", () => {
    expect(kgPerUnit(acero, "var", "Varilla 3/8 pulg x 12 m", getCountry("MX")).kgPerUnit).toBeCloseTo(6.72, 2);
    expect(kgPerUnit(acero, "var", "Fierro Ø12 mm", getCountry("CL")).kgPerUnit).toBeCloseTo(0.888 * 12, 2);
    expect(kgPerUnit(acero, "var", 'Varilla 1/2"', getCountry("PE")).kgPerUnit).toBeCloseTo(0.994 * 9, 2);
    expect(kgPerUnit(acero, "var", "Varilla sin diámetro", getCountry("PE")).kgPerUnit).toBeNull();
  });
});

describe("Agente 1: clasificación por reglas", () => {
  it.each([
    ["CEMENTO PORTLAND TIPO I (BOLSA 42.5 KG)", "cemento_tipo_i"],
    ["Cemento Portland Puzolánico Tipo IP", "cemento_adicionado_ip"],
    ["Cemento CPC 30R", "cemento_adicionado_ip"],
    ["Concreto premezclado f'c=210 kg/cm2", "concreto_210"],
    ["Concreto f'c 210 con cemento tipo IP", "concreto_adicionado_210"],
    ["Hormigón H25", "concreto_210"],
    ["Block de concreto 15x20x40", "bloque_concreto"],
    ["Fierro corrugado 1/2", "acero_corrugado"],
    ["Alambre negro N°16", "alambre_acero"],
    ["Tabique rojo recocido", "ladrillo_arcilla"],
    ["Perfil de aluminio", "aluminio_primario"],
    ["Ventana aluminio reciclado", "aluminio_reciclado"],
    ["Piedra chancada 1/2 pulg", "grava"],
  ])("%s -> %s", (desc, id) => {
    const r = matchMaterial(desc);
    expect(r.material?.id).toBe(id);
    expect(r.method).toBe("regla");
  });
  it("lo desconocido nunca pasa sin revisión", () => {
    const r = matchMaterial("Aditivo plastificante p/ concreto");
    expect(r.method === "regla").toBe(false);
    expect(r.confidence).toBeLessThan(0.7);
  });
});

describe("Demo Perú (cálculo verificado a mano)", () => {
  let items: LineItem[];
  let warnings: string[];
  beforeAll(async () => {
    delete process.env.GEMINI_API_KEY;
    const r = await extract("presupuesto_colegio_lima_PE.csv", demo("presupuesto_colegio_lima_PE.csv"), getCountry("PE"));
    items = r.items;
    warnings = r.warnings;
  });

  it("lee 15 renglones e ignora títulos y el total", () => {
    expect(items).toHaveLength(15);
  });
  it("solo el aditivo queda para revisión", () => {
    const rev = items.filter((i) => i.needsReview).map((i) => i.description);
    expect(rev).toEqual(["Aditivo plastificante p/ concreto"]);
    expect(warnings.some((w) => w.includes("revisión"))).toBe(true);
  });
  it("totales de CO2 y costo", () => {
    // el aditivo se excluye (sin material confirmado): renglón se descarta del CO2 pero su costo sí cuenta
    const withoutAditivo = items.map((i) => (i.needsReview ? { ...i, materialId: null } : i));
    const { simulation: s, optimization: o } = analyze({ country: "PE", items: withoutAditivo });
    expect(s.totalCo2Kg).toBeCloseTo(181679.2, 0);
    expect(s.totalCost).toBeCloseTo(312610, 2);
    expect(s.hotspots).toEqual(["concreto_210", "cemento_tipo_i", "acero_corrugado"]);
    expect(s.paretoTop3Pct).toBeCloseTo(77.9, 1);
    expect(s.excludedRows).toHaveLength(1);
    // Agente 3: acero (27 720) + cemento (14 280) + concreto (12 960) = 54 960 kg
    const rec = o.substitutions.filter((x) => x.recommended).map((x) => x.fromId);
    expect(rec).toEqual(["acero_corrugado", "cemento_tipo_i", "concreto_210"]);
    expect(o.co2SavedKg).toBeCloseTo(54960, 0);
    expect(o.co2SavedPct).toBeCloseTo(30.3, 1);
    expect(o.costDelta).toBeCloseTo(-1350, 2); // +2838 −2928 −1260
    expect(o.scenarioCost).toBeCloseTo(311260, 2);
  });
  it("si el usuario confirma el aditivo como otro material, se recalcula", () => {
    const fixed = items.map((i) =>
      i.needsReview ? { ...i, materialId: "pintura", method: "manual" as const, confidence: 1 } : i,
    );
    const { items: out, simulation } = analyze({ country: "PE", items: fixed });
    const ad = out.find((i) => i.description.startsWith("Aditivo"))!;
    expect(ad.needsReview).toBe(false);
    expect(ad.qtyKg).toBe(200); // 40 gln × 5 kg
    expect(simulation.excludedRows).toHaveLength(0);
  });
  it("permite desactivar sustituciones", () => {
    const { optimization } = analyze({ country: "PE", items, accepted: ["cemento_tipo_i"] });
    expect(optimization.co2SavedKg).toBeCloseTo(14280, 0);
    expect(optimization.costDelta).toBeCloseTo(-2928, 2);
  });
});

describe("Demo México (varillas, sacos de 50 kg, mano de obra)", () => {
  it("convierte varillas y excluye mano de obra", async () => {
    const { items } = await extract("x.csv", demo("presupuesto_vivienda_monterrey_MX.csv"), getCountry("MX"));
    expect(items).toHaveLength(13);
    const v38 = items.find((i) => i.description.includes("3/8"))!;
    expect(v38.qtyKg).toBeCloseTo(1450 * 6.72, 1);
    const cem = items.find((i) => i.description.startsWith("Cemento"))!;
    expect(cem.qtyKg).toBe(820 * 50);
    const mo = items.find((i) => i.description.startsWith("Mano de obra"))!;
    expect(mo.needsReview).toBe(true);
    const { simulation } = analyze({ country: "MX", items });
    expect(simulation.excludedRows).toContain(mo.row);
    expect(simulation.totalCo2Kg).toBeGreaterThan(0);
  });
});

describe("Demo Chile (punto y coma, coma decimal, sacos de 25 kg)", () => {
  it("interpreta números chilenos y sacos de 25 kg", async () => {
    const { items } = await extract("x.csv", demo("presupuesto_edificio_santiago_CL.csv"), getCountry("CL"));
    expect(items).toHaveLength(9);
    const h = items.find((i) => i.description.startsWith("Hormigón"))!;
    expect(h.qty).toBe(412.5);
    expect(h.total).toBe(39187500);
    const c = items.find((i) => i.description.startsWith("Cemento"))!;
    expect(c.qty).toBe(2150);
    expect(c.qtyKg).toBe(2150 * 25);
    expect(items.every((i) => !i.needsReview)).toBe(true);
    const { optimization } = analyze({ country: "CL", items });
    // el aluminio ya es reciclado: no debe proponerse sustitución
    expect(optimization.substitutions.some((s) => s.fromId.startsWith("aluminio"))).toBe(false);
    expect(optimization.substitutions.find((s) => s.fromId === "acero_corrugado")?.norm).toContain("NCh 204");
  });
});

describe("Agente 3: carta PDF", () => {
  it("genera un PDF válido sin IA y con normas del país", async () => {
    delete process.env.GEMINI_API_KEY;
    const { items } = await extract("x.csv", demo("presupuesto_colegio_lima_PE.csv"), getCountry("PE"));
    const { simulation, optimization } = analyze({ country: "PE", items });
    const { pdf, usedAi } = await buildLetterPdf(
      getCountry("PE"),
      { projectName: "Colegio Inicial – Módulo 2 aulas", entity: "Programa Nacional de Infraestructura Educativa", author: "Ing. Responsable" },
      simulation,
      optimization,
    );
    expect(usedAi).toBe(false);
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(2000);
  });
  it("pdfSafe elimina símbolos fuera de WinAnsi", () => {
    expect(pdfSafe("≈ 0.9 kgCO₂e ≥ 75% ₲")).toBe("aprox.  0.9 kgCO2e >= 75% PYG ");
  });
});

describe("errores con datos inválidos", () => {
  it("rechaza archivos sin encabezados reconocibles", async () => {
    const bad = new TextEncoder().encode("a,b,c\n1,2,3\n").buffer as ArrayBuffer;
    await expect(extract("x.csv", bad, getCountry("PE"))).rejects.toThrow(/columnas requeridas/);
  });
  it("rechaza país no soportado", () => {
    expect(() => getCountry("ZZ")).toThrow(/no soportado/);
  });
  it("rechaza cantidades negativas enviadas por el cliente", () => {
    const item = { row: 2, description: "Arena", unit: "m3", unitRaw: "m3", qty: -5, unitPrice: null, total: null, materialId: "arena",
      confidence: 1, method: "manual", kgPerUnit: null, qtyKg: null, note: "", needsReview: false } as LineItem;
    expect(() => analyze({ country: "PE", items: [item] })).toThrow(/Cantidad inválida/);
  });
});

describe("Demo Colombia en Excel (.xlsx con fórmulas y título combinado)", () => {
  it("encuentra el encabezado en la fila 4 y lee resultados de fórmulas", async () => {
    const { items } = await extract("presupuesto_aulas_bogota_CO.xlsx", demo("presupuesto_aulas_bogota_CO.xlsx"), getCountry("CO"));
    expect(items).toHaveLength(8);
    expect(items[0].row).toBe(5);
    const acero = items.find((i) => i.description.startsWith("Acero"))!;
    expect(acero.materialId).toBe("acero_corrugado");
    expect(acero.total).toBe(31000 * 4600);
    const cem = items.find((i) => i.description.startsWith("Cemento"))!;
    expect(cem.materialId).toBe("cemento_adicionado_ip"); // "uso general" (GU) en Colombia es cemento adicionado
    expect(cem.qtyKg).toBe(900 * 50);
    expect(items.every((i) => !i.needsReview)).toBe(true);
    const { optimization } = analyze({ country: "CO", items });
    expect(optimization.substitutions.find((s) => s.fromId === "acero_corrugado")?.norm).toContain("NTC 2289");
  });
});
