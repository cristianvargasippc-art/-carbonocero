// Genera un presupuesto de demo en Excel (Colombia, con títulos, fórmulas y celdas combinadas)
import ExcelJS from "exceljs";
const wb = new ExcelJS.Workbook();
const ws = wb.addWorksheet("Presupuesto");
ws.addRow(["CONSTRUCTORA EJEMPLO S.A.S."]);
ws.mergeCells("A1:F1");
ws.addRow(["Presupuesto de obra – Bloque de aulas, Bogotá"]);
ws.addRow([]);
ws.addRow(["Ítem", "Descripción", "Unidad", "Cantidad", "Valor unitario", "Valor total"]);
const rows = [
  ["1.1", "Concreto 3000 psi premezclado", "m3", 260, 520000],
  ["1.2", "Cemento gris uso general bulto 50 kg", "bulto", 900, 32000],
  ["1.3", "Acero de refuerzo 60.000 psi (fy 420 MPa)", "kg", 31000, 4600],
  ["1.4", "Bloque de concreto 12x20x40", "und", 15000, 2900],
  ["1.5", "Ladrillo tolete común", "und", 20000, 1100],
  ["1.6", "Arena de peña", "m3", 120, 85000],
  ["1.7", "Triturado 3/4", "m3", 140, 110000],
  ["2.1", "Ventanería en aluminio", "kg", 700, 52000],
];
rows.forEach((r, i) => {
  const n = 5 + i;
  ws.addRow([...r, { formula: `D${n}*E${n}`, result: r[3] * r[4] }]);
});
await wb.xlsx.writeFile("public/demo/presupuesto_aulas_bogota_CO.xlsx");
console.log("ok");
