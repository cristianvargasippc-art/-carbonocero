import { describe, expect, it } from "vitest";
import { parseTextDeterministic, rowsToTable } from "@/lib/capture";
import { toCsvExportUrl } from "@/lib/live/sheets";
import { estimateTable, inferProject, validateParams } from "@/lib/project";
import { buildPlan } from "@/lib/plan";
import { extractTable } from "@/lib/agents/extractor";
import { analyze } from "@/lib/pipeline";
import { elementGroups } from "@/lib/elements";
import { getCountry } from "@/lib/data";

const PE = getCountry("PE");

describe("Agente de captura (texto libre, sin IA)", () => {
  const text = `Pedido semana 49:
- 180 bolsas de cemento tipo I
- fierro corrugado 1/2": 2.4 toneladas
- 22 m3 de concreto premezclado f'c 210
- ladrillo king kong 18 huecos: 6 millares
Mano de obra: 4 operarios`;
  const rows = parseTextDeterministic(text, ".");

  it("extrae cantidades, convierte toneladas y millares e ignora lo que no tiene unidad", () => {
    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatchObject({ unit: "bls", qty: 180 });
    expect(rows[1]).toMatchObject({ unit: "kg", qty: 2400 });
    expect(rows[2]).toMatchObject({ unit: "m3", qty: 22 });
    expect(rows[3]).toMatchObject({ unit: "und", qty: 6000 });
  });

  it("el Agente 1 reconoce los renglones capturados", async () => {
    const ext = await extractTable(rowsToTable(rows), PE);
    expect(ext.items.map((i) => i.materialId)).toEqual(["cemento_tipo_i", "acero_corrugado", "concreto_210", "ladrillo_arcilla"]);
    expect(ext.items[0].qtyKg).toBe(180 * 42.5);
  });
});

describe("Google Sheets en vivo", () => {
  it("convierte enlaces de edición y publicados a exportación CSV", () => {
    expect(toCsvExportUrl("https://docs.google.com/spreadsheets/d/AbC_123/edit#gid=456"))
      .toBe("https://docs.google.com/spreadsheets/d/AbC_123/export?format=csv&gid=456");
    expect(toCsvExportUrl("https://docs.google.com/spreadsheets/d/e/2PACX-xyz/pubhtml"))
      .toBe("https://docs.google.com/spreadsheets/d/e/2PACX-xyz/pub?output=csv&gid=0");
  });
  it("rechaza otros dominios (evita SSRF)", () => {
    expect(() => toCsvExportUrl("http://169.254.169.254/latest")).toThrow(/Google Sheets/);
    expect(() => toCsvExportUrl("https://evil.com/spreadsheets/d/x")).toThrow(/Google Sheets/);
  });
});

describe("Estimación paramétrica y plano", () => {
  it("todas las filas estimadas se clasifican por reglas, sin revisión", async () => {
    const p = validateParams({ kind: "vivienda", areaM2: 120, floors: 2 });
    const ext = await extractTable(estimateTable(p), PE);
    expect(ext.items).toHaveLength(12);
    expect(ext.items.filter((i) => i.needsReview)).toEqual([]);
    expect(ext.items.every((i) => i.method === "regla")).toBe(true);
  });

  it("valida parámetros fuera de rango", () => {
    expect(() => validateParams({ kind: "vivienda", areaM2: 5, floors: 1 })).toThrow();
    expect(() => validateParams({ kind: "edificio", areaM2: 500, floors: 99 })).toThrow();
  });

  it("deduce tipología, pisos y área desde el presupuesto", async () => {
    const ext = await extractTable({ rows: [["Descripción", "Unidad", "Cantidad"], ["Concreto premezclado f'c=210", "m3", 130]] }, PE);
    const p = inferProject(ext.items, "Edificio residencial de 5 pisos, Santiago");
    expect(p).toMatchObject({ kind: "edificio", floors: 5, areaM2: Math.round(130 / 0.32) });
  });

  it.each(["vivienda", "colegio", "edificio"] as const)("el plano de %s cubre el área de la planta sin huecos", (kind) => {
    const plan = buildPlan({ kind, areaM2: 400, floors: 2, source: "parametros", note: "" });
    for (const lv of plan.levels) {
      const sum = lv.rooms.reduce((s, r) => s + r.w * r.h, 0);
      expect(Math.abs(sum - plan.width * plan.depth)).toBeLessThan(plan.width * plan.depth * 0.01);
      expect(lv.rooms.every((r) => r.x >= -0.01 && r.y >= -0.01 && r.x + r.w <= plan.width + 0.01 && r.y + r.h <= plan.depth + 0.01)).toBe(true);
    }
    expect(plan.columns.length).toBeGreaterThanOrEqual(4);
    expect(plan.wallLengthTotal).toBeGreaterThan(0);
  });

  it("los grupos del plano suman el total y reflejan las sustituciones", async () => {
    const ext = await extractTable(estimateTable({ kind: "colegio", areaM2: 300, floors: 1 }), PE);
    const { simulation, optimization } = analyze({ country: "PE", items: ext.items });
    const g = elementGroups(simulation, optimization);
    const before = g.reduce((s, x) => s + x.co2Before, 0);
    const after = g.reduce((s, x) => s + x.co2After, 0);
    expect(before).toBeCloseTo(simulation.totalCo2Kg, 0);
    expect(after).toBeCloseTo(optimization.scenarioCo2Kg, 0);
    expect(g.find((x) => x.id === "estructura")?.changed).toBe(true);
  });
});
