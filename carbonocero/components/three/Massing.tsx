"use client";

import { useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { ContactShadows, Html, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { wallSegments, type Plan, type Seg } from "@/lib/plan";
import type { ElementGroup } from "@/lib/elements";
import { nf } from "@/lib/format";

const H = 2.7, SLAB = 0.2, STEP = H + SLAB;

interface Props { plan: Plan; groups: ElementGroup[]; after: boolean; explode: boolean; levelIndex: number }

function useGroupMaterial(group: ElementGroup | undefined, after: boolean, fallback: string, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: fallback, roughness: 0.7, ...opts }), [fallback]); // eslint-disable-line react-hooks/exhaustive-deps
  const target = useMemo(() => new THREE.Color(), []);
  useFrame((_, dt) => {
    target.set(group ? (after ? group.colorAfter : group.color) : fallback);
    mat.color.lerp(target, Math.min(1, dt * 3));
    mat.emissive.copy(mat.color).multiplyScalar(after && group?.changed ? 0.18 : 0.02);
  });
  return mat;
}

function Wall({ s, t, mat, y }: { s: Seg; t: number; mat: THREE.Material; y: number }) {
  const len = Math.hypot(s[2] - s[0], s[3] - s[1]);
  const ang = Math.atan2(s[3] - s[1], s[2] - s[0]);
  return (
    <mesh position={[(s[0] + s[2]) / 2, y + H / 2, (s[1] + s[3]) / 2]} rotation={[0, -ang, 0]} material={mat} castShadow>
      <boxGeometry args={[len + t, H, t]} />
    </mesh>
  );
}

function Building({ plan, groups, after, explode }: Props) {
  const g = (id: string) => groups.find((x) => x.id === id);
  const wallMat = useGroupMaterial(g("muros"), after, "#d0704f");
  const strMat = useGroupMaterial(g("estructura"), after, "#9aa3ad");
  const glassMat = useGroupMaterial(g("vanos"), after, "#8ec5e8", { transparent: true, opacity: 0.55, roughness: 0.1, metalness: 0.3 });
  const gap = useRef(0);

  const floors = useMemo(() => {
    const out: { lv: number; walls: ReturnType<typeof wallSegments>; isTop: boolean }[] = [];
    for (const l of plan.levels) {
      const ws = wallSegments(l.rooms, plan.width, plan.depth);
      for (let r = 0; r < l.repeat; r++) out.push({ lv: plan.levels.indexOf(l), walls: ws, isTop: false });
    }
    if (out.length) out[out.length - 1].isTop = true;
    return out;
  }, [plan]);

  const groupsRef = useRef<THREE.Group[]>([]);
  useFrame((_, dt) => {
    gap.current = THREE.MathUtils.lerp(gap.current, explode ? 1.6 : 0, Math.min(1, dt * 4));
    groupsRef.current.forEach((grp, i) => grp && (grp.position.y = i * (STEP + gap.current)));
  });

  const W = plan.width, D = plan.depth;
  const windows = (W: number, D: number) => {
    const out: { p: [number, number, number]; r: number; w: number }[] = [];
    for (let x = 1.8; x < W - 1; x += 3.2) { out.push({ p: [x, 1.45, -0.09], r: 0, w: 1.6 }); out.push({ p: [x, 1.45, D + 0.09], r: 0, w: 1.6 }); }
    for (let z = 1.8; z < D - 1; z += 3.2) { out.push({ p: [-0.09, 1.45, z], r: Math.PI / 2, w: 1.6 }); out.push({ p: [W + 0.09, 1.45, z], r: Math.PI / 2, w: 1.6 }); }
    return out;
  };
  const wins = useMemo(() => windows(W, D), [W, D]);
  const totalH = floors.length * STEP;
  const wallsG = g("muros"), strG = g("estructura");

  return (
    <group position={[-W / 2, 0, -D / 2]}>
      {floors.map((f, i) => {
        return (
          <group key={i} ref={(el) => { if (el) groupsRef.current[i] = el; }}>
            <mesh position={[W / 2, SLAB / 2, D / 2]} material={strMat} receiveShadow>
              <boxGeometry args={[W + 0.3, SLAB, D + 0.3]} />
            </mesh>
            {f.walls.exterior.map((s, k) => <Wall key={"e" + k} s={s} t={0.25} mat={wallMat} y={SLAB} />)}
            {f.walls.interior.map((s, k) => <Wall key={"i" + k} s={s} t={0.14} mat={wallMat} y={SLAB} />)}
            {plan.columns.map(([x, z], k) => (
              <mesh key={"c" + k} position={[x, SLAB + H / 2, z]} material={strMat} castShadow>
                <boxGeometry args={[0.4, H + 0.02, 0.4]} />
              </mesh>
            ))}
            {wins.map((w, k) => (
              <mesh key={"w" + k} position={[w.p[0], SLAB + w.p[1] - 0.2, w.p[2]]} rotation={[0, w.r, 0]} material={glassMat}>
                <boxGeometry args={[w.w, 1.3, 0.06]} />
              </mesh>
            ))}
            {f.isTop && (
              <mesh position={[W / 2, STEP + SLAB / 2, D / 2]} material={strMat}>
                <boxGeometry args={[W + 0.3, SLAB, D + 0.3]} />
              </mesh>
            )}
          </group>
        );
      })}
      {wallsG && (
        <Html position={[W + 0.6, totalH * 0.55, D * 0.5]} style={{ pointerEvents: "none" }}>
          <div className={`callout ${after && wallsG.changed ? "on" : ""}`}>
            <i style={{ background: after ? wallsG.colorAfter : wallsG.color }} />
            Muros · {after ? wallsG.materialAfter : wallsG.material}
            <b>{nf((after ? wallsG.co2After : wallsG.co2Before) / 1000, 1)} t</b>
          </div>
        </Html>
      )}
      {strG && (
        <Html position={[W * 0.35, totalH + 1.2, D * 0.5]} style={{ pointerEvents: "none" }} center>
          <div className={`callout left ${after && strG.changed ? "on" : ""}`}>
            <i style={{ background: after ? strG.colorAfter : strG.color }} />
            Estructura · {after ? strG.materialAfter : strG.material}
            <b>{nf((after ? strG.co2After : strG.co2Before) / 1000, 1)} t</b>
          </div>
        </Html>
      )}
    </group>
  );
}

export default function Massing(props: Props) {
  const size = Math.max(props.plan.width, props.plan.depth, props.plan.floors * STEP);
  const d = size * 1.9 + 6;
  return (
    <Canvas shadows camera={{ position: [d * 0.75, d * 0.6, d * 0.85], fov: 35 }} dpr={[1, 2]} gl={{ antialias: true, alpha: true }}>
      <ambientLight intensity={0.55} />
      <directionalLight position={[20, 30, 15]} intensity={1.6} castShadow shadow-mapSize={[1024, 1024]} />
      <directionalLight position={[-15, 10, -10]} intensity={0.4} color="#9fc2ff" />
      <Building {...props} />
      <ContactShadows position={[0, -0.01, 0]} opacity={0.45} scale={size * 3} blur={2.4} far={size} />
      <gridHelper args={[size * 3, Math.round(size * 3), "#2d4a7a", "#1a2c4d"]} position={[0, -0.02, 0]} />
      <OrbitControls makeDefault enablePan screenSpacePanning zoomSpeed={0.8} minDistance={size * 0.35} maxDistance={size * 4} maxPolarAngle={1.45}
        target={[0, (props.plan.floors * STEP) / 3, 0]} autoRotate autoRotateSpeed={0.6} enableDamping />
    </Canvas>
  );
}
