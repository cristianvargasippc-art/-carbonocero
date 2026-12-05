import type { ProjectInfo, ProjectKind } from "./project";

/**
 * Generador de planos esquemáticos (anteproyecto) a partir de la tipología, área y pisos.
 * No reemplaza el plano del arquitecto: sirve para ubicar en el edificio dónde está el carbono
 * (estructura, muros, vanos) y cómo cambia con cada sustitución.
 */
export type RoomUse = "social" | "intimo" | "humedo" | "circulacion" | "aula" | "servicio" | "exterior";
export interface Room { name: string; use: RoomUse; x: number; y: number; w: number; h: number }
export interface Level { index: number; label: string; repeat: number; rooms: Room[] }
export interface Plan {
  kind: ProjectKind;
  width: number;
  depth: number;
  floors: number;
  floorArea: number;
  levels: Level[]; // plantas distintas (primer piso, típica…)
  columns: [number, number][];
  walls: { exterior: Seg[]; interior: Seg[] }; // por planta típica
  wallLengthTotal: number; // m lineales de muro en todo el edificio
}
export type Seg = [number, number, number, number];

const r2 = (n: number) => Math.round(n * 100) / 100;

interface Item { name: string; use: RoomUse; w: number }

/** Partición binaria proporcional (treemap): cada recinto recibe un rectángulo con área ∝ peso. */
function partition(items: Item[], x: number, y: number, w: number, h: number, out: Room[]) {
  if (items.length === 1) {
    out.push({ name: items[0].name, use: items[0].use, x: r2(x), y: r2(y), w: r2(w), h: r2(h) });
    return;
  }
  const total = items.reduce((s, i) => s + i.w, 0);
  let acc = 0, k = 0;
  for (; k < items.length - 1; k++) {
    if (acc + items[k].w / 2 >= total / 2 && k > 0) break;
    acc += items[k].w;
  }
  k = Math.max(1, k);
  const a = items.slice(0, k), b = items.slice(k);
  const fa = a.reduce((s, i) => s + i.w, 0) / total;
  if (w >= h) {
    partition(a, x, y, w * fa, h, out);
    partition(b, x + w * fa, y, w * (1 - fa), h, out);
  } else {
    partition(a, x, y, w, h * fa, out);
    partition(b, x, y + h * fa, w, h * (1 - fa), out);
  }
}

function footprint(kind: ProjectKind, area: number): [number, number] {
  // proporciones típicas: lote profundo (vivienda), pabellón alargado (colegio), planta compacta (edificio)
  if (kind === "colegio") {
    // pabellón: aula de ~7 m de fondo + galería; en módulos pequeños, al menos 6 m de fondo
    const d = Math.min(9.5, Math.max(6, Math.sqrt(area / 2.6)));
    return [r2(area / d), r2(d)];
  }
  const ratio = kind === "vivienda" ? 1 / 1.7 : 1.25;
  const w = Math.sqrt(area * ratio);
  return [r2(w), r2(area / w)];
}

function viviendaLevels(floors: number, A: number, W: number, D: number): Level[] {
  if (floors === 1) {
    const rooms: Room[] = [];
    partition([
      { name: "Sala-comedor", use: "social", w: 0.3 }, { name: "Cocina", use: "humedo", w: 0.12 },
      { name: "Lavandería", use: "servicio", w: 0.06 }, { name: "Baño", use: "humedo", w: 0.06 },
      { name: "Dormitorio 2", use: "intimo", w: 0.14 }, { name: "Dormitorio principal", use: "intimo", w: 0.2 },
      { name: "Pasadizo", use: "circulacion", w: 0.06 }, { name: "Jardín", use: "exterior", w: 0.06 },
    ], 0, 0, W, D, rooms);
    return [{ index: 1, label: "Planta única", repeat: 1, rooms }];
  }
  const p1: Room[] = [], p2: Room[] = [];
  partition([
    { name: "Jardín", use: "exterior", w: 0.1 }, { name: "Sala", use: "social", w: 0.22 }, { name: "Comedor", use: "social", w: 0.16 },
    { name: "Escalera", use: "circulacion", w: 0.08 }, { name: "Baño visitas", use: "humedo", w: 0.05 },
    { name: "Cocina", use: "humedo", w: 0.15 }, { name: "Estudio", use: "intimo", w: 0.12 }, { name: "Patio-lavandería", use: "servicio", w: 0.12 },
  ], 0, 0, W, D, p1);
  partition([
    { name: "Dormitorio principal", use: "intimo", w: 0.26 }, { name: "Baño principal", use: "humedo", w: 0.07 },
    { name: "Escalera / hall", use: "circulacion", w: 0.12 }, { name: "Baño", use: "humedo", w: 0.06 },
    { name: "Dormitorio 2", use: "intimo", w: 0.17 }, { name: "Dormitorio 3", use: "intimo", w: 0.17 }, { name: "Estar familiar", use: "social", w: 0.15 },
  ], 0, 0, W, D, p2);
  return [
    { index: 1, label: "Primer piso", repeat: 1, rooms: p1 },
    { index: 2, label: floors > 2 ? `Planta alta típica (×${floors - 1})` : "Segundo piso", repeat: floors - 1, rooms: p2 },
  ];
}

function colegioLevels(floors: number, A: number, W: number, D: number): Level[] {
  const corridor = Math.min(3, Math.max(1.8, D * 0.26));
  const top = D - corridor;
  const mk = (first: boolean): Room[] => {
    const aulas = Math.max(1, Math.round((W * top - 40) / 56));
    const items: Item[] = [
      ...(first ? [{ name: "Dirección", use: "servicio" as RoomUse, w: 18 }] : [{ name: "Sala de profesores", use: "servicio" as RoomUse, w: 18 }]),
      ...Array.from({ length: aulas }, (_, i) => ({ name: `Aula ${first ? i + 1 : `${i + 1}B`}`, use: "aula" as RoomUse, w: 56 })),
      { name: "SS.HH.", use: "humedo", w: 16 },
      ...(floors > 1 ? [{ name: "Escalera", use: "circulacion" as RoomUse, w: 14 }] : []),
    ];
    const total = items.reduce((s, i) => s + i.w, 0);
    let x = 0;
    const rooms: Room[] = items.map((it) => {
      const w = (W * it.w) / total;
      const r = { name: it.name, use: it.use, x: r2(x), y: 0, w: r2(w), h: r2(top) };
      x += w;
      return r;
    });
    rooms.push({ name: first ? "Galería / corredor" : "Corredor", use: "circulacion", x: 0, y: r2(top), w: W, h: r2(corridor) });
    return rooms;
  };
  const levels: Level[] = [{ index: 1, label: floors > 1 ? "Primer piso" : "Planta única", repeat: 1, rooms: mk(true) }];
  if (floors > 1) levels.push({ index: 2, label: floors > 2 ? `Planta típica (×${floors - 1})` : "Segundo piso", repeat: floors - 1, rooms: mk(false) });
  return levels;
}

function edificioLevels(floors: number, A: number, W: number, D: number): Level[] {
  const typical: Room[] = [];
  const core = Math.max(24, A * 0.12);
  const dpto = (A - core) / 4;
  partition([
    { name: "Dpto. A", use: "intimo", w: dpto }, { name: "Dpto. B", use: "intimo", w: dpto },
    { name: "Núcleo: escalera + ascensor", use: "circulacion", w: core },
    { name: "Dpto. C", use: "intimo", w: dpto }, { name: "Dpto. D", use: "intimo", w: dpto },
  ], 0, 0, W, D, typical);
  const ground: Room[] = [];
  partition([
    { name: "Lobby", use: "social", w: A * 0.18 }, { name: "Dpto. 101", use: "intimo", w: (A - core - A * 0.3) / 2 },
    { name: "Núcleo: escalera + ascensor", use: "circulacion", w: core },
    { name: "Dpto. 102", use: "intimo", w: (A - core - A * 0.3) / 2 }, { name: "Depósitos / cuarto de basura", use: "servicio", w: A * 0.12 },
  ], 0, 0, W, D, ground);
  return [
    { index: 1, label: "Primer piso", repeat: 1, rooms: ground },
    { index: 2, label: `Planta típica (×${floors - 1})`, repeat: floors - 1, rooms: typical },
  ];
}

/** Segmentos únicos de muro a partir de los bordes de los recintos. */
export function wallSegments(rooms: Room[], W: number, D: number): { exterior: Seg[]; interior: Seg[] } {
  const ext: Seg[] = [[0, 0, W, 0], [W, 0, W, D], [W, D, 0, D], [0, D, 0, 0]];
  const seen = new Set<string>();
  const interior: Seg[] = [];
  const eps = 0.05;
  for (const r of rooms) {
    const edges: Seg[] = [
      [r.x, r.y, r.x + r.w, r.y], [r.x + r.w, r.y, r.x + r.w, r.y + r.h],
      [r.x, r.y + r.h, r.x + r.w, r.y + r.h], [r.x, r.y, r.x, r.y + r.h],
    ];
    for (const e of edges) {
      const onBorder =
        (Math.abs(e[1] - e[3]) < eps && (Math.abs(e[1]) < eps || Math.abs(e[1] - D) < eps)) ||
        (Math.abs(e[0] - e[2]) < eps && (Math.abs(e[0]) < eps || Math.abs(e[0] - W) < eps));
      if (onBorder) continue;
      const k = e.map((v) => Math.round(v * 10)).sort((a, b) => a - b).join(",") + (Math.abs(e[1] - e[3]) < eps ? "h" : "v");
      if (seen.has(k)) continue;
      seen.add(k);
      interior.push(e.map(r2) as Seg);
    }
  }
  return { exterior: ext, interior };
}

const segLen = (s: Seg) => Math.hypot(s[2] - s[0], s[3] - s[1]);

export function buildPlan(p: ProjectInfo): Plan {
  const floors = Math.max(1, Math.min(30, Math.round(p.floors)));
  const floorArea = Math.max(30, p.areaM2 / floors);
  const [W, D] = footprint(p.kind, floorArea);
  const levels = p.kind === "vivienda" ? viviendaLevels(floors, floorArea, W, D)
    : p.kind === "colegio" ? colegioLevels(floors, floorArea, W, D)
    : edificioLevels(Math.max(2, floors), floorArea, W, D);
  const nx = Math.max(2, Math.ceil(W / 5) + 1), ny = Math.max(2, Math.ceil(D / 5) + 1);
  const columns: [number, number][] = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) columns.push([r2((W * i) / (nx - 1)), r2((D * j) / (ny - 1))]);
  const typical = levels[levels.length - 1];
  const walls = wallSegments(typical.rooms, W, D);
  const wallLengthTotal = levels.reduce((s, l) => {
    const ws = wallSegments(l.rooms, W, D);
    return s + l.repeat * [...ws.exterior, ...ws.interior].reduce((a, x) => a + segLen(x), 0);
  }, 0);
  return { kind: p.kind, width: W, depth: D, floors: p.kind === "edificio" ? Math.max(2, floors) : floors, floorArea: r2(floorArea), levels, columns, walls, wallLengthTotal: Math.round(wallLengthTotal) };
}
