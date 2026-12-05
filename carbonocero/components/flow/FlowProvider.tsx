"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { COUNTRIES, type Country } from "@/lib/data";
import type { LineItem } from "@/lib/agents/extractor";
import type { IngestPayload } from "@/lib/ingest";
import type { EstimateParams, ProjectInfo } from "@/lib/project";

export const DEMOS = [
  { file: "presupuesto_colegio_lima_PE.csv", country: "PE", label: "Perú · Colegio en Lima", project: "Colegio Inicial – Módulo de 2 aulas, Lima", entity: "Programa Nacional de Infraestructura Educativa (PRONIED)" },
  { file: "presupuesto_vivienda_monterrey_MX.csv", country: "MX", label: "México · Vivienda en Monterrey", project: "Conjunto habitacional – 12 viviendas, Monterrey", entity: "Comité de Adquisiciones del proyecto" },
  { file: "presupuesto_edificio_santiago_CL.csv", country: "CL", label: "Chile · Edificio en Santiago", project: "Edificio residencial de 5 pisos, Santiago", entity: "Mandante del proyecto" },
  { file: "presupuesto_aulas_bogota_CO.xlsx", country: "CO", label: "Colombia · Aulas en Bogotá (Excel)", project: "Bloque de aulas, Bogotá", entity: "Entidad contratante del proyecto" },
];

export type Data = IngestPayload & { syncDelta?: { at: string; co2Kg: number; rows: number } | null };
export interface Meta { projectName: string; entity: string; author: string }

export interface FlowState {
  country: string;
  c: Country;
  data: Data | null;
  meta: Meta;
  busy: string | null;
  error: string | null;
  accepted: string[];
  sheetUrl: string;
  autoSync: boolean;
  setCountry: (code: string) => void;
  setMeta: (m: Meta) => void;
  setSheetUrl: (u: string) => void;
  setAutoSync: (v: boolean) => void;
  upload: (file: File, code?: string) => Promise<void>;
  loadDemo: (i: number) => Promise<void>;
  syncSheet: (silent?: boolean) => Promise<void>;
  captureText: (text: string) => Promise<void>;
  estimate: (p: EstimateParams) => Promise<void>;
  setMaterial: (row: number, materialId: string) => void;
  toggleSub: (fromId: string) => void;
  setProject: (p: ProjectInfo) => void;
  downloadLetter: () => Promise<void>;
  reset: () => void;
  money: (n: number) => string;
}

const Ctx = createContext<FlowState | null>(null);
export const useFlow = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error("useFlow fuera de FlowProvider");
  return v;
};

const KEY = "carbonocero:v2";
const SYNC_MS = 30000;

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? `Error ${res.status}`);
  return json as T;
}

export function FlowProvider({ children }: { children: React.ReactNode }) {
  const [country, setCountry] = useState("PE");
  const [data, setData] = useState<Data | null>(null);
  const [meta, setMeta] = useState<Meta>({ projectName: "", entity: "", author: "Ing. Responsable de Costos y Presupuestos" });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sheetUrl, setSheetUrl] = useState("");
  const [autoSync, setAutoSync] = useState(false);
  const loaded = useRef(false);
  const dataRef = useRef<Data | null>(null);
  dataRef.current = data;

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (s.country) setCountry(s.country);
        if (s.data?.project) setData(s.data);
        if (s.meta) setMeta(s.meta);
        if (s.sheetUrl) setSheetUrl(s.sheetUrl);
      }
    } catch { /* sin almacenamiento: se arranca vacío */ }
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    try { sessionStorage.setItem(KEY, JSON.stringify({ country, data, meta, sheetUrl })); } catch { /* ignorar */ }
  }, [country, data, meta, sheetUrl]);

  const c = COUNTRIES.find((x) => x.code === country) ?? COUNTRIES[0];
  const accepted = useMemo(
    () => data?.optimization.substitutions.filter((s) => s.accepted).map((s) => s.fromId) ?? [],
    [data],
  );
  const hint = `${meta.projectName}`;

  const run = useCallback(async (label: string, fn: () => Promise<Data>, silent = false) => {
    if (!silent) { setBusy(label); setError(null); }
    try {
      setData(await fn());
    } catch (e) {
      setError((e as Error).message);
      if (!silent) setData(null);
    } finally {
      if (!silent) setBusy(null);
    }
  }, []);

  const upload = useCallback(async (file: File, code?: string) => {
    await run("Leyendo el presupuesto…", async () => {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("country", code ?? country);
      fd.append("hint", hint);
      const res = await fetch("/api/extract", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      return json;
    });
  }, [country, hint, run]);

  const loadDemo = useCallback(async (i: number) => {
    const d = DEMOS[i];
    setCountry(d.country);
    setMeta((m) => ({ ...m, projectName: d.project, entity: d.entity }));
    const blob = await (await fetch(`/demo/${d.file}`)).blob();
    await run("Leyendo el presupuesto…", async () => {
      const fd = new FormData();
      fd.append("file", new File([blob], d.file, { type: blob.type }));
      fd.append("country", d.country);
      fd.append("hint", d.project);
      const res = await fetch("/api/extract", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      return json;
    });
  }, [run]);

  /** Fuente viva: relee la hoja; si ya había análisis, conserva las sustituciones elegidas y reporta el cambio. */
  const syncSheet = useCallback(async (silent = false) => {
    if (!sheetUrl) { setError("Pega primero el enlace de la hoja"); return; }
    const prev = dataRef.current;
    await run("Sincronizando con Google Sheets…", async () => {
      let next = await postJson<Data>("/api/ingest", { source: "sheets", country, url: sheetUrl, hint });
      if (prev && prev.provenance?.input.kind === "sheets") {
        const keep = prev.optimization.substitutions.filter((s) => s.accepted).map((s) => s.fromId);
        const re = await postJson<Partial<Data>>("/api/analyze", { country, items: next.items, accepted: keep });
        next = { ...next, ...re, project: prev.project.source === "parametros" ? prev.project : next.project };
        next.syncDelta = {
          at: next.provenance.input.at,
          co2Kg: next.simulation.totalCo2Kg - prev.simulation.totalCo2Kg,
          rows: next.items.length - prev.items.length,
        };
      }
      return next;
    }, silent);
  }, [sheetUrl, country, hint, run]);

  useEffect(() => {
    if (!autoSync || !sheetUrl) return;
    const id = setInterval(() => { if (document.visibilityState === "visible") syncSheet(true); }, SYNC_MS);
    return () => clearInterval(id);
  }, [autoSync, sheetUrl, syncSheet]);

  const captureText = useCallback(async (text: string) => {
    await run("El agente de captura está estructurando el texto…", () => postJson<Data>("/api/ingest", { source: "texto", country, text, hint }));
  }, [country, hint, run]);

  const estimate = useCallback(async (params: EstimateParams) => {
    await run("Estimando metrados por m²…", () => postJson<Data>("/api/ingest", { source: "estimacion", country, params }));
  }, [country, run]);

  const reanalyze = useCallback(async (items: LineItem[], acc?: string[]) => {
    const cur = dataRef.current;
    if (!cur) return;
    setBusy("Recalculando…");
    setError(null);
    try {
      const json = await postJson<Partial<Data> & { fx?: Data["provenance"]["fx"] }>("/api/analyze", { country: cur.simulation.country, items, accepted: acc });
      const { fx, ...rest } = json;
      setData({ ...cur, ...rest, provenance: fx ? { ...cur.provenance, fx } : cur.provenance });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }, []);

  const setMaterial = useCallback((row: number, materialId: string) => {
    if (!data) return;
    const items = data.items.map((i) =>
      i.row === row ? { ...i, materialId: materialId || null, method: "manual" as const, confidence: 1 } : i,
    );
    reanalyze(items, accepted);
  }, [data, accepted, reanalyze]);

  const toggleSub = useCallback((fromId: string) => {
    if (!data || busy) return;
    const next = accepted.includes(fromId) ? accepted.filter((x) => x !== fromId) : [...accepted, fromId];
    reanalyze(data.items, next);
  }, [data, busy, accepted, reanalyze]);

  const setProject = useCallback((p: ProjectInfo) => {
    setData((d) => (d ? { ...d, project: p } : d));
  }, []);

  const downloadLetter = useCallback(async () => {
    if (!data) return;
    setBusy("Redactando la carta…");
    setError(null);
    try {
      const res = await fetch("/api/letter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ country: data.simulation.country, items: data.items, accepted, meta }),
      });
      if (!res.ok) throw new Error((await res.json()).error);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = "carta_justificacion_tecnica.pdf";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }, [data, accepted, meta]);

  const reset = useCallback(() => { setData(null); setError(null); setAutoSync(false); }, []);
  const money = useCallback((n: number) => `${c.symbol} ${Math.round(n).toLocaleString("es", { useGrouping: "always" } as Intl.NumberFormatOptions)}`, [c]);

  const value: FlowState = {
    country, c, data, meta, busy, error, accepted, sheetUrl, autoSync,
    setCountry, setMeta, setSheetUrl, setAutoSync, upload, loadDemo, syncSheet, captureText, estimate,
    setMaterial, toggleSub, setProject, downloadLetter, reset, money,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
