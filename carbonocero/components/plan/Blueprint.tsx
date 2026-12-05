"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { wallSegments, type Level, type Plan, type Room, type Seg } from "@/lib/plan";
import type { ElementGroup, GroupId } from "@/lib/elements";
import { nf } from "@/lib/format";

const USE_FILL: Record<Room["use"], string> = {
  social: "rgba(155,124,246,.10)", intimo: "rgba(120,170,255,.08)", humedo: "rgba(95,168,211,.16)",
  circulacion: "rgba(255,255,255,.035)", aula: "rgba(245,184,46,.09)", servicio: "rgba(226,207,158,.08)", exterior: "rgba(67,194,107,.12)",
};

interface Props {
  plan: Plan;
  level: Level;
  groups: ElementGroup[];
  after: boolean;
  focus: GroupId | null;
  co2PerM2: number;
  /** Intensidad del presupuesto original, para comparar con el escenario bajo en carbono. */
  co2PerM2Before: number;
}

/** Color del mapa de calor según la banda de intensidad (kgCO₂e/m²): <250 bajo, <450 típico, resto alto. */
function heatFor(v: number) {
  if (v < 250) return { color: "#3ddc84", text: "#7ef0b0", opacity: 0.16, label: "bajo" };
  if (v < 450) return { color: "#ffa61e", text: "#ffc76e", opacity: 0.16, label: "típico" };
  return { color: "#ff5500", text: "#ff9a6b", opacity: 0.2, label: "alto" };
}

/** Plano de planta estilo "blueprint": muros, columnas, vanos, puertas, cotas y recintos. */
export function Blueprint({ plan, level, groups, after, focus, co2PerM2, co2PerM2Before }: Props) {
  const [hover, setHover] = useState<Room | null>(null);
  const heat = heatFor(co2PerM2);
  const cut = co2PerM2Before > 0 ? (1 - co2PerM2 / co2PerM2Before) * 100 : 0;
  const W = plan.width, D = plan.depth;
  const pad = Math.max(2.2, Math.max(W, D) * 0.09);
  const walls = useMemo(() => wallSegments(level.rooms, W, D), [level, W, D]);
  const g = (id: GroupId) => groups.find((x) => x.id === id);
  const col = (id: GroupId, fallback: string) => {
    const x = g(id);
    return x ? (after ? x.colorAfter : x.color) : fallback;
  };
  const dim = (id: GroupId) => (focus && focus !== id ? 0.18 : 1);
  const wallC = col("muros", "#d0704f"), strC = col("estructura", "#9aa3ad"), winC = col("vanos", "#8ec5e8");
  const fs = Math.max(0.32, Math.min(0.55, Math.max(W, D) / 34));

  // ventanas: una por recinto habitable sobre la fachada
  const windows: Seg[] = [];
  for (const r of level.rooms) {
    if (r.use === "circulacion" || r.use === "exterior") continue;
    const L = (a: number, b: number) => [a + (b - a) * 0.3, a + (b - a) * 0.7];
    if (r.y < 0.05) { const [a, b] = L(r.x, r.x + r.w); windows.push([a, 0, b, 0]); }
    else if (Math.abs(r.y + r.h - D) < 0.05) { const [a, b] = L(r.x, r.x + r.w); windows.push([a, D, b, D]); }
    else if (r.x < 0.05) { const [a, b] = L(r.y, r.y + r.h); windows.push([0, a, 0, b]); }
    else if (Math.abs(r.x + r.w - W) < 0.05) { const [a, b] = L(r.y, r.y + r.h); windows.push([W, a, W, b]); }
  }
  // puertas: arco de 0.9 m en el borde inferior de cada recinto interior
  const doors = level.rooms
    .filter((r) => r.use !== "exterior" && r.y + r.h < D - 0.05 && r.w > 1.4)
    .map((r) => ({ x: r.x + 0.25, y: r.y + r.h, r: Math.min(0.9, r.w * 0.35) }));

  // ── Zoom y desplazamiento: viewBox dinámico (rueda/pellizco sobre el cursor, arrastrar, doble clic, botones)
  const bw = W + pad * 2, bh = D + pad * 2;
  const home = useMemo(() => ({ z: 1, cx: W / 2, cy: D / 2 }), [W, D]);
  const [view, setView] = useState(home);
  useEffect(() => setView(home), [home, level]);
  const vw = bw / view.z, vh = bh / view.z;
  const vb = `${view.cx - vw / 2} ${view.cy - vh / 2} ${vw} ${vh}`;

  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<number | null>(null);
  const [full, setFull] = useState(false);

  const clampView = useCallback((v: { z: number; cx: number; cy: number }) => {
    const z = Math.max(1, Math.min(8, v.z));
    const hw = bw / z / 2, hh = bh / z / 2;
    const lo = (c: number, half: number, size: number) => Math.max(-pad + half, Math.min(-pad + size - half, c));
    return { z, cx: lo(v.cx, hw, bw), cy: lo(v.cy, hh, bh) };
  }, [bw, bh, pad]);

  const toSvg = (clientX: number, clientY: number) => {
    const svg = svgRef.current, m = svg?.getScreenCTM();
    if (!svg || !m) return null;
    const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };
  /** Acerca/aleja manteniendo fijo el punto bajo el cursor. */
  const zoomAt = useCallback((factor: number, clientX?: number, clientY?: number) => {
    setView((v) => {
      const z = Math.max(1, Math.min(8, v.z * factor));
      const p = clientX === undefined ? null : toSvg(clientX, clientY!);
      if (!p) return clampView({ ...v, z });
      const k = v.z / z;
      return clampView({ z, cx: p.x - (p.x - v.cx) * k, cy: p.y - (p.y - v.cy) * k });
    });
  }, [clampView]);

  // la rueda necesita un listener no pasivo para evitar que la página haga scroll
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    // Ctrl/⌘ + rueda (y el pellizco del trackpad, que llega con ctrlKey) acercan; en pantalla completa basta la rueda.
    // Sin modificador, la rueda sigue desplazando la página.
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey || document.fullscreenElement)) return;
      e.preventDefault();
      zoomAt(Math.exp(-e.deltaY * (e.ctrlKey && Math.abs(e.deltaY) < 30 ? 0.01 : 0.0015)), e.clientX, e.clientY);
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  useEffect(() => {
    const onFs = () => setFull(document.fullscreenElement === wrapRef.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    if (pts.length === 2) {
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinch.current) zoomAt(d / pinch.current, (pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
      pinch.current = d;
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const v = viewRef.current;
    const s = Math.max(bw / v.z / rect.width, bh / v.z / rect.height); // unidades SVG por píxel
    setView(clampView({ ...v, cx: v.cx - (e.clientX - prev.x) * s, cy: v.cy - (e.clientY - prev.y) * s }));
  };
  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else wrapRef.current?.requestFullscreen?.();
  };

  return (
    <div className={`bp-wrap ${full ? "full" : ""}`} ref={wrapRef}>
      <div className="bp-zoom" role="group" aria-label="Zoom del plano">
        <button type="button" onClick={() => zoomAt(1.4)} aria-label="Acercar">+</button>
        <span>{Math.round(view.z * 100)}%</span>
        <button type="button" onClick={() => zoomAt(1 / 1.4)} aria-label="Alejar" disabled={view.z <= 1}>−</button>
        <button type="button" onClick={() => setView(home)} aria-label="Ver todo el plano" title="Ver todo">⤢</button>
        <button type="button" onClick={toggleFull} aria-label={full ? "Salir de pantalla completa" : "Pantalla completa"} title="Pantalla completa">{full ? "✕" : "⛶"}</button>
      </div>
      <span className="bp-hint">Ctrl + rueda, pellizco o doble clic para acercar · arrastra para moverte</span>
      <div className={`bp-badge ${after ? "low" : ""}`} style={{ ["--h" as string]: heat.color }}>
        <small>{after ? "Escenario bajo en carbono" : "Presupuesto original"}</small>
        <b>{nf(co2PerM2)} <span>kgCO₂e/m²</span></b>
        <em>
          Nivel {heat.label}
          {after && cut > 0.05 ? ` · −${nf(cut, 1)}% vs. original (${nf(co2PerM2Before)})` : ""}
        </em>
      </div>
      <svg ref={svgRef} viewBox={vb} className={`blueprint ${view.z > 1 ? "zoomed" : ""}`} role="img" aria-label={`Plano de ${level.label}, ${nf(W, 1)} por ${nf(D, 1)} metros`}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        onDoubleClick={(e) => zoomAt(1.8, e.clientX, e.clientY)}>
        <defs>
          <pattern id="bp-minor" width="1" height="1" patternUnits="userSpaceOnUse">
            <path d="M1 0H0V1" fill="none" stroke="rgba(130,180,255,.10)" strokeWidth="0.02" />
          </pattern>
          <pattern id="bp-major" width="5" height="5" patternUnits="userSpaceOnUse">
            <rect width="5" height="5" fill="url(#bp-minor)" />
            <path d="M5 0H0V5" fill="none" stroke="rgba(130,180,255,.22)" strokeWidth="0.03" />
          </pattern>
          <pattern id="hatch" width="0.4" height="0.4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="0.4" stroke="rgba(67,194,107,.35)" strokeWidth="0.06" />
          </pattern>
        </defs>
        <rect x={-pad} y={-pad} width={W + pad * 2} height={D + pad * 2} fill="url(#bp-major)" />

        {/* recintos */}
        {level.rooms.map((r) => (
          <g key={r.name + r.x + r.y} onMouseEnter={() => setHover(r)} onMouseLeave={() => setHover(null)} className="bp-room">
            <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={r.use === "exterior" ? "url(#hatch)" : USE_FILL[r.use]}
              stroke={hover === r ? "#fff" : "none"} strokeWidth={0.06} />
            {/* mapa de calor de carbono: el color del recinto sigue la banda de intensidad del escenario */}
            {r.use !== "exterior" && <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={heat.color} className="bp-heat" style={{ opacity: heat.opacity }} />}
            {r.w > 1.6 && r.h > 1.2 && (
              <text x={r.x + r.w / 2} y={r.y + r.h / 2} textAnchor="middle" className="bp-label" fontSize={Math.min(fs, r.w / 7)}>
                <tspan x={r.x + r.w / 2} dy="-0.7em">{r.name}</tspan>
                <tspan x={r.x + r.w / 2} dy="1.25em" className="bp-area">{nf(r.w * r.h, 1)} m²</tspan>
                {r.use !== "exterior" && (
                  <tspan x={r.x + r.w / 2} dy="1.3em" className="bp-co2" style={{ fill: heat.text }} fontSize={Math.min(fs, r.w / 7) * (r.w < 3 ? 0.72 : 0.9)}>
                    {nf((r.w * r.h * co2PerM2) / 1000, 2)} t CO₂e
                  </tspan>
                )}
              </text>
            )}
          </g>
        ))}

        {/* muros */}
        <g style={{ opacity: dim("muros") }} className="bp-walls">
          {walls.interior.map((s, i) => (
            <line key={"i" + i} x1={s[0]} y1={s[1]} x2={s[2]} y2={s[3]} stroke={wallC} strokeWidth={0.15} strokeLinecap="square" pathLength={1} className="draw" style={{ animationDelay: `${i * 25}ms` }} />
          ))}
          {walls.exterior.map((s, i) => (
            <line key={"e" + i} x1={s[0]} y1={s[1]} x2={s[2]} y2={s[3]} stroke={wallC} strokeWidth={0.28} strokeLinecap="square" pathLength={1} className="draw" />
          ))}
        </g>

        {/* vanos */}
        <g style={{ opacity: dim("vanos") }}>
          {windows.map((s, i) => (
            <g key={"w" + i}>
              <line x1={s[0]} y1={s[1]} x2={s[2]} y2={s[3]} stroke="#0b1a33" strokeWidth={0.3} />
              <line x1={s[0]} y1={s[1]} x2={s[2]} y2={s[3]} stroke={winC} strokeWidth={0.1} />
            </g>
          ))}
          {doors.map((d, i) => (
            <g key={"d" + i} fill="none" stroke="rgba(220,235,255,.75)" strokeWidth={0.04}>
              <line x1={d.x} y1={d.y} x2={d.x} y2={d.y - d.r} />
              <path d={`M ${d.x} ${d.y - d.r} A ${d.r} ${d.r} 0 0 1 ${d.x + d.r} ${d.y}`} strokeDasharray="0.12 0.08" />
            </g>
          ))}
        </g>

        {/* columnas */}
        <g style={{ opacity: dim("estructura") }}>
          {plan.columns.map(([x, y], i) => (
            <rect key={"c" + i} x={x - 0.18} y={y - 0.18} width={0.36} height={0.36} fill={strC} stroke="#0b1a33" strokeWidth={0.03} />
          ))}
        </g>

        {/* cotas */}
        <g className="bp-dim" fontSize={fs * 0.9}>
          <line x1={0} y1={-pad * 0.45} x2={W} y2={-pad * 0.45} />
          <line x1={0} y1={-pad * 0.6} x2={0} y2={-pad * 0.3} />
          <line x1={W} y1={-pad * 0.6} x2={W} y2={-pad * 0.3} />
          <text x={W / 2} y={-pad * 0.58} textAnchor="middle">{nf(W, 2)} m</text>
          <line x1={-pad * 0.45} y1={0} x2={-pad * 0.45} y2={D} />
          <line x1={-pad * 0.6} y1={0} x2={-pad * 0.3} y2={0} />
          <line x1={-pad * 0.6} y1={D} x2={-pad * 0.3} y2={D} />
          <text x={-pad * 0.58} y={D / 2} textAnchor="middle" transform={`rotate(-90 ${-pad * 0.58} ${D / 2})`}>{nf(D, 2)} m</text>
        </g>

        {/* norte */}
        <g transform={`translate(${W + pad * 0.5} ${-pad * 0.5})`} className="bp-north">
          <circle r={pad * 0.22} fill="none" />
          <path d={`M0 ${-pad * 0.2} L ${pad * 0.08} ${pad * 0.1} L 0 ${pad * 0.04} L ${-pad * 0.08} ${pad * 0.1} Z`} />
          <text y={-pad * 0.27} textAnchor="middle" fontSize={fs * 0.8}>N</text>
        </g>
      </svg>
      {hover && (
        <div className="bp-tip">
          <b>{hover.name}</b> · {nf(hover.w, 2)} × {nf(hover.h, 2)} m = {nf(hover.w * hover.h, 1)} m²
          <br />≈ {nf((hover.w * hover.h * co2PerM2) / 1000, 2)} t CO₂e incorporadas (prorrateo por área)
        </div>
      )}
    </div>
  );
}
