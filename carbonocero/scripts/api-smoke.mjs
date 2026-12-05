// Prueba de humo contra un servidor en marcha: node scripts/api-smoke.mjs [baseUrl]
// Úsala también contra la URL de Vercel después de desplegar.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.argv[2] || "http://localhost:3000";
const DEMO = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "demo");
let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) fails++; };

async function extract(file, country, name = file) {
  const fd = new FormData();
  if (file) fd.append("file", new Blob([readFileSync(path.join(DEMO, file))]), name);
  fd.append("country", country);
  const res = await fetch(`${BASE}/api/extract`, { method: "POST", body: fd });
  return { status: res.status, json: await res.json() };
}
const post = (route, body) =>
  fetch(`${BASE}/api/${route}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });

// 1. Casos válidos por país
const pe = await extract("presupuesto_colegio_lima_PE.csv", "PE");
ok(pe.status === 200 && pe.json.items.length === 15, "PE: 15 renglones");
ok(Math.abs(pe.json.simulation.totalCo2Kg - 181679.2) < 1, `PE: CO2 total 181.7 t (${pe.json.simulation.totalCo2Kg})`);
ok(pe.json.optimization.costDelta === -1350, `PE: ahorro S/ 1,350 (${pe.json.optimization.costDelta})`);
for (const [f, c, n] of [
  ["presupuesto_vivienda_monterrey_MX.csv", "MX", 13],
  ["presupuesto_edificio_santiago_CL.csv", "CL", 9],
  ["presupuesto_aulas_bogota_CO.xlsx", "CO", 8],
]) {
  const r = await extract(f, c);
  ok(r.status === 200 && r.json.items.length === n && r.json.optimization.co2SavedPct > 0,
    `${c}: ${r.json.items?.length} renglones, −${r.json.optimization?.co2SavedPct}% CO2, Δ costo ${r.json.optimization?.costDelta} ${r.json.simulation?.currency}`);
}

// 2. Corrección manual y sustituciones
const fixed = pe.json.items.map((i) => (i.needsReview ? { ...i, materialId: "pintura", method: "manual", confidence: 1 } : i));
const an = await (await post("analyze", { country: "PE", items: fixed })).json();
ok(an.simulation.excludedRows.length === 0 && an.items.every((i) => !i.needsReview), "Corrección manual elimina pendientes");
const only = await (await post("analyze", { country: "PE", items: pe.json.items, accepted: ["acero_corrugado"] })).json();
ok(Math.abs(only.optimization.co2SavedKg - 27720) < 1, `Solo acero aceptado → −27.7 t (${only.optimization.co2SavedKg})`);

// 3. Carta PDF
const letter = await post("letter", { country: "PE", items: pe.json.items, meta: { projectName: "Colegio – demo", entity: "PRONIED", author: "Ing. Demo" } });
const pdf = Buffer.from(await letter.arrayBuffer());
ok(letter.status === 200 && pdf.subarray(0, 5).toString() === "%PDF-" && pdf.length > 2000, `Carta PDF (${pdf.length} bytes, IA=${letter.headers.get("x-letter-ai")})`);

// 4. Datos inválidos → errores claros, nunca 500
const cases = [
  ["sin archivo", await extract(null, "PE")],
  ["país inexistente", await extract("presupuesto_colegio_lima_PE.csv", "ZZ")],
  [".xls antiguo", await extract("presupuesto_colegio_lima_PE.csv", "PE", "viejo.xls")],
];
for (const [name, r] of cases) ok(r.status >= 400 && r.status < 500 && r.json.error, `Rechaza ${name}: ${r.json.error}`);
const badJson = await post("analyze", "{malo");
ok(badJson.status === 422, "Rechaza JSON mal formado");
const neg = await post("analyze", { country: "PE", items: [{ ...pe.json.items[0], qty: -1 }] });
ok(neg.status === 422, `Rechaza cantidad negativa: ${(await neg.json()).error}`);
const noSubs = await post("letter", { country: "PE", items: pe.json.items, accepted: [], meta: {} });
ok(noSubs.status === 422, `Carta sin sustituciones: ${(await noSubs.json()).error}`);

// 5. Fuentes en vivo: estimación, texto libre, Google Sheets y estado
const est = await (await post("ingest", { source: "estimacion", country: "PE", params: { kind: "colegio", areaM2: 900, floors: 2 } })).json();
ok(est.items?.length === 12 && est.project?.kind === "colegio", `Estimación por m²: ${est.items?.length} renglones, ${est.project?.kind}`);
const txt = await (await post("ingest", { source: "texto", country: "PE", text: "Obra del colegio:\n- 180 bolsas de cemento tipo I\n- fierro 1/2: 2.4 toneladas\n- 22 m3 de concreto f'c 210" })).json();
ok(txt.items?.length === 3 && txt.items[1].qtyKg === 2400 && txt.project?.kind === "colegio", `Texto libre → ${txt.items?.length} renglones, ${txt.project?.kind} (${txt.provenance?.input.detail})`);
const ssrf = await post("ingest", { source: "sheets", country: "PE", url: "http://169.254.169.254/latest" });
ok(ssrf.status >= 400 && ssrf.status < 500, `Sheets rechaza dominios ajenos: ${(await ssrf.json()).error}`);
const st = await (await fetch(`${BASE}/api/status`)).json();
ok(st.fx && st.catalog, `Estado: tipo de cambio ${st.fx?.live ? "en vivo" : "local"}, IA ${st.ai?.enabled ? "activa" : "apagada"}`);

console.log(fails ? `\n${fails} prueba(s) fallaron` : "\nTodas las pruebas de API pasaron");
process.exit(fails ? 1 : 0);
