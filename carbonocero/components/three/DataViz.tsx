"use client";

import { useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Html, RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { MATERIALS } from "@/lib/data";
import type { LineItem } from "@/lib/agents/extractor";
import type { Simulation } from "@/lib/agents/simulator";
import type { Optimization } from "@/lib/agents/substitutor";
import { nf, shortName } from "@/lib/format";

const CAT_COLOR: Record<string, string> = {
  Concreto: "#a9b0ae", Cemento: "#d8d4cc", Acero: "#6f8fb3", "Mampostería": "#c8644a", Agregados: "#c9a873",
  Metales: "#b9c2cc", Acabados: "#e6d7b8", Instalaciones: "#5fa8d3", Madera: "#a7743f",
};
const catOf = (id: string | null) => MATERIALS.find((m) => m.id === id)?.category ?? "";

const ease = (cur: number, target: number, dt: number, k = 6) => cur + (target - cur) * Math.min(1, dt * k);

/* ---------- Etapa 0/1 sin datos: la hoja del presupuesto flotando ---------- */
export function Sheet({ busy, x }: { busy: boolean; x: number }) {
  const ref = useRef<THREE.Group>(null!);
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    ref.current.position.y = 0.85 + Math.sin(t * 1.4) * 0.08;
    ref.current.rotation.y = busy ? ref.current.rotation.y + dt * 4 : -0.35 + Math.sin(t * 0.7) * 0.2;
  });
  return (
    <group ref={ref} position={[x, 0.85, 0.9]} rotation={[-0.15, 0, 0]} scale={0.72}>
      <RoundedBox args={[1.2, 1.55, 0.04]} radius={0.04}>
        <meshStandardMaterial color="#fbfbf7" roughness={0.8} />
      </RoundedBox>
      <mesh position={[0, 0.52, 0.025]}>
        <boxGeometry args={[0.9, 0.12, 0.01]} />
        <meshStandardMaterial color="#43c26b" />
      </mesh>
      {Array.from({ length: 7 }, (_, i) => (
        <mesh key={i} position={[-0.06 * (i % 2), 0.3 - i * 0.13, 0.025]}>
          <boxGeometry args={[0.8 - 0.12 * (i % 3), 0.04, 0.01]} />
          <meshStandardMaterial color="#c9cfcb" />
        </mesh>
      ))}
      <Html position={[0, -0.95, 0]} center style={{ pointerEvents: "none" }}>
        <div className="hint3d">{busy ? "Leyendo…" : "Datos de obra"}</div>
      </Html>
    </group>
  );
}

/* ---------- Etapa 1: cada renglón es un bloque de material ---------- */
function Block({ item, x, z, i, onPick }: { item: LineItem; x: number; z: number; i: number; onPick: (row: number) => void }) {
  const ref = useRef<THREE.Mesh>(null!);
  const born = useRef<number | null>(null);
  const [hover, setHover] = useState(false);
  const review = item.needsReview;
  const color = review ? "#f0b44c" : item.materialId ? CAT_COLOR[catOf(item.materialId)] ?? "#9aa59f" : "#6b7280";
  const h = 0.16 + Math.min(0.7, Math.log10(1 + (item.qtyKg ?? 0)) * 0.11);

  useFrame(({ clock }, dt) => {
    if (born.current === null) born.current = clock.elapsedTime;
    const t = clock.elapsedTime - born.current - i * 0.07;
    const targetY = t > 0 ? h / 2 : 3.5;
    ref.current.position.y = ease(ref.current.position.y, targetY, dt, t > 0 ? 9 : 100);
    const m = ref.current.material as THREE.MeshStandardMaterial;
    m.emissiveIntensity = review ? 0.35 + Math.sin(clock.elapsedTime * 5) * 0.3 : hover ? 0.25 : 0;
  });

  return (
    <mesh
      ref={ref}
      position={[x, 3.5, z]}
      onPointerOver={(e) => { e.stopPropagation(); setHover(true); document.body.style.cursor = "pointer"; }}
      onPointerOut={() => { setHover(false); document.body.style.cursor = ""; }}
      onClick={(e) => { e.stopPropagation(); onPick(item.row); }}
    >
      <boxGeometry args={[0.34, h, 0.34]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0} roughness={0.6} />
      {(hover || review) && (
        <Html position={[0, h / 2 + 0.22, 0]} center style={{ pointerEvents: "none" }}>
          {hover ? (
            <div className="tip3d">
              <b>Fila {item.row}</b> · {item.description.slice(0, 48)}
              <br />
              {item.qtyKg !== null ? `${nf(item.qtyKg)} kg` : "sin material"} · {item.method}
            </div>
          ) : (
            <div className="q3d">?</div>
          )}
        </Html>
      )}
    </mesh>
  );
}

export function ItemBlocks({ items, onPick }: { items: LineItem[]; onPick: (row: number) => void }) {
  const cols = Math.ceil(Math.sqrt(items.length * 2));
  const rows = Math.ceil(items.length / cols);
  const gap = 0.46;
  return (
    <group position={[0, 0, 0.9]}>
      {items.map((it, i) => {
        const c = i % cols, r = Math.floor(i / cols);
        return (
          <Block key={it.row + ":" + it.materialId} item={it} i={i} onPick={onPick}
            x={(c - (cols - 1) / 2) * gap} z={(r - (rows - 1) / 2) * gap} />
        );
      })}
    </group>
  );
}

/* ---------- Etapas 2 y 3: barras de CO2 por material; en la 3 se encogen al sustituir ---------- */
function Bar({
  x, label, co2, after, max, mode, color, share, onToggle, narrow,
}: {
  x: number; label: string; co2: number; after: number | null; max: number;
  mode: "hot" | "plain" | "accepted" | "available"; color: string; share: number;
  onToggle?: () => void; narrow: boolean;
}) {
  const ref = useRef<THREE.Group>(null!);
  const mat = useRef<THREE.MeshStandardMaterial>(null!);
  const [hover, setHover] = useState(false);
  const H = 2;
  const full = Math.max(0.04, (co2 / max) * H);
  const target = Math.max(0.04, ((after ?? co2) / max) * H);
  const tc = useMemo(() => new THREE.Color(), []);
  const goal = useMemo(() => new THREE.Color(color), [color]);

  useFrame(({ clock }, dt) => {
    ref.current.scale.y = ease(ref.current.scale.y, target, dt, 4);
    tc.copy(mat.current.color).lerp(goal, Math.min(1, dt * 5));
    mat.current.color.copy(tc);
    mat.current.emissive.copy(tc);
    mat.current.emissiveIntensity =
      mode === "available" ? 0.25 + Math.sin(clock.elapsedTime * 4) * 0.2 : hover ? 0.3 : mode === "accepted" ? 0.15 : 0.05;
  });

  const clickable = !!onToggle;
  return (
    <group position={[x, 0, 0.9]}>
      {after !== null && (
        <mesh position={[0, full / 2, 0]}>
          <boxGeometry args={[0.46, full, 0.46]} />
          <meshBasicMaterial color={color} transparent opacity={0.12} wireframe={false} depthWrite={false} />
        </mesh>
      )}
      <group ref={ref} scale={[1, 0.04, 1]}>
        <mesh
          position={[0, 0.5, 0]}
          onPointerOver={(e) => { e.stopPropagation(); setHover(true); document.body.style.cursor = clickable ? "pointer" : "help"; }}
          onPointerOut={() => { setHover(false); document.body.style.cursor = ""; }}
          onClick={(e) => { e.stopPropagation(); onToggle?.(); }}
        >
          <boxGeometry args={[0.42, 1, 0.42]} />
          <meshStandardMaterial ref={mat} roughness={0.45} color="#9aa59f" />
        </mesh>
      </group>
      <Html position={[0, Math.max(full, target) + 0.22, 0]} center style={{ pointerEvents: "none" }}>
        <div className={`val3d ${mode}`}>{nf((after ?? co2) / 1000, 1)} t</div>
      </Html>
      {(!narrow || hover) && (
        <Html position={[0, -0.22, 0.25]} center style={{ pointerEvents: "none" }}>
          <div className="lab3d">{label}</div>
        </Html>
      )}
      {hover && (
        <Html position={[0, full + 0.65, 0]} center style={{ pointerEvents: "none" }}>
          <div className="tip3d">
            <b>{label}</b> · {nf(share, 1)}% del total
            {after !== null && <><br />{nf(co2 / 1000, 1)} → {nf(after / 1000, 1)} t CO₂e</>}
            {mode === "available" && <><br />Clic para aplicar la sustitución</>}
            {mode === "accepted" && <><br />Clic para quitarla</>}
          </div>
        </Html>
      )}
    </group>
  );
}

export function CarbonBars({
  sim, opt, stage, onToggle, narrow, accent,
}: {
  sim: Simulation; opt: Optimization; stage: 2 | 3; onToggle: (id: string) => void; narrow: boolean; accent: string;
}) {
  const list = sim.byMaterial.filter((m) => m.co2Kg > 0).slice(0, narrow ? 5 : 7);
  const max = Math.max(...list.map((m) => m.co2Kg), 1);
  const gap = narrow ? 0.7 : 0.66;
  const subs = new Map(opt.substitutions.map((s) => [s.fromId, s]));
  return (
    <group>
      {list.map((m, i) => {
        const s = subs.get(m.materialId);
        let mode: "hot" | "plain" | "accepted" | "available" = sim.hotspots.includes(m.materialId) ? "hot" : "plain";
        let after: number | null = null;
        let color = mode === "hot" ? accent : "#9aa59f";
        if (stage === 3) {
          if (s?.accepted) { mode = "accepted"; after = s.co2AfterKg; color = "#43c26b"; }
          else if (s) { mode = "available"; color = "#9b7cf6"; }
          else { mode = "plain"; color = "#9aa59f"; }
        }
        return (
          <Bar key={m.materialId} x={(i - (list.length - 1) / 2) * gap} label={shortName(m.name).split(" ").slice(0, 2).join(" ").slice(0, 14)}
            co2={m.co2Kg} after={after} max={max} mode={mode} color={color} share={m.sharePct} narrow={narrow}
            onToggle={stage === 3 && s ? () => onToggle(m.materialId) : undefined} />
        );
      })}
    </group>
  );
}
