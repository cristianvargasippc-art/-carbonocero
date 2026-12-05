import Papa from "papaparse";
import ExcelJS from "exceljs";
import { normalizeText } from "./text";

export type Cell = string | number | null;
export interface RawTable {
  rows: Cell[][];
}

/** Lee CSV (coma, punto y coma o tabulador) o XLSX y devuelve una tabla de celdas. */
export async function readTable(fileName: string, data: ArrayBuffer): Promise<RawTable> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".xlsx")) return readXlsx(data);
  if (lower.endsWith(".xls")) throw new Error("Formato .xls antiguo no soportado: guarda el archivo como .xlsx o .csv");
  const text = new TextDecoder("utf-8").decode(data).replace(/^﻿/, "");
  const parsed = Papa.parse<string[]>(text, { skipEmptyLines: true, delimitersToGuess: [";", ",", "\t", "|"] });
  return { rows: parsed.data.map((r) => r.map((c) => (c === "" ? null : c))) };
}

async function readXlsx(data: ArrayBuffer): Promise<RawTable> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(data);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("El Excel no tiene hojas");
  const rows: Cell[][] = [];
  ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    // conservar la numeración real de Excel aunque haya filas vacías
    while (rows.length < rowNumber - 1) rows.push([]);
    const out: Cell[] = [];
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      let v: unknown = cell.value;
      if (v && typeof v === "object") {
        const o = v as { result?: unknown; richText?: { text: string }[]; text?: string };
        if ("result" in o) v = o.result;
        else if (o.richText) v = o.richText.map((t) => t.text).join("");
        else if (o.text) v = o.text;
      }
      out[col - 1] = typeof v === "number" || typeof v === "string" ? v : v == null ? null : String(v);
    });
    rows.push(Array.from(out, (c) => c ?? null));
  });
  return { rows };
}

export interface ColumnMap {
  headerRow: number;
  desc: number;
  unit: number;
  qty: number;
  price: number | null;
  total: number | null;
}

const COLS = {
  desc: /^(descrip|concepto|insumo|material|recurso|detalle|partida desc|nombre)/,
  unit: /^(und|unid|unidad|u\.?m|um\b|u\b|medida)/,
  qty: /^(metrado|cantidad|cant\b|cant\.|volumen|qty)/,
  price: /^(p\.?\s*u|precio\s*unit|precio\b|p\.?\s*unit|valor\s*unit|costo\s*unit|pu\b)/,
  total: /^(parcial|importe|total|subtotal|valor\s*total|monto)/,
};

/** Busca la fila de encabezados en las primeras 20 filas y detecta columnas. */
export function detectColumns(table: RawTable): ColumnMap {
  for (let r = 0; r < Math.min(20, table.rows.length); r++) {
    const cells = table.rows[r].map((c) => normalizeText(String(c ?? "")));
    const find = (re: RegExp) => cells.findIndex((c) => re.test(c));
    const desc = find(COLS.desc);
    const qty = find(COLS.qty);
    const unit = find(COLS.unit);
    if (desc >= 0 && qty >= 0 && unit >= 0) {
      const price = find(COLS.price);
      const total = find(COLS.total);
      return { headerRow: r, desc, unit, qty, price: price >= 0 ? price : null, total: total >= 0 ? total : null };
    }
  }
  throw new Error(
    "No se encontraron las columnas requeridas. El archivo debe tener encabezados de Descripción, Unidad y Cantidad/Metrado.",
  );
}
