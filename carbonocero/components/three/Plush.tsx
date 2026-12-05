"use client";

import { useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CrewAgent, Shape } from "@/lib/crew";

/* ---------- Pelaje por "shell texturing": capas desplazadas por la normal con hebras recortadas ---------- */
const SHELLS = 18;
const FUR = 0.16;

const vert = /* glsl */ `
uniform float uH; uniform float uLen;
varying vec3 vBase; varying vec3 vN;
void main() {
  vBase = position;
  vec3 p = position + normal * uLen * uH;
  p.y -= uLen * uH * uH * 0.45;            // las puntas caen un poco: aspecto de peluche
  vN = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const frag = /* glsl */ `
uniform vec3 uColor; uniform float uH; uniform float uDensity; uniform float uGlow;
varying vec3 vBase; varying vec3 vN;
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
void main() {
  if (uH > 0.0) {
    vec3 q = vBase * uDensity;
    vec3 f = fract(q) - 0.5;
    float len = 0.55 + 0.45 * hash(floor(q));
    if (uH > len) discard;
    if (length(f) > 0.62 * (1.0 - uH / len)) discard;
  }
  vec3 n = normalize(vN);
  float diff = max(dot(n, normalize(vec3(0.35, 0.8, 0.6))), 0.0);
  float ao = mix(0.42, 1.0, uH);
  vec3 col = uColor * (0.38 + 0.72 * diff) * ao;
  col += uColor * 0.35 * pow(1.0 - abs(n.z), 2.0) * uH;   // brillo suave en el borde
  col += uColor * uGlow * 0.25;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function makeShape(shape: Shape): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.SphereGeometry(1, 72, 54);
  g.deleteAttribute("uv");
  g.deleteAttribute("normal");
  g = mergeVertices(g);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    if (shape === "brick") {
      const p = 4.2;
      const s = Math.pow(Math.abs(v.x) ** p + Math.abs(v.y) ** p + Math.abs(v.z) ** p, 1 / p);
      v.divideScalar(s).multiply(new THREE.Vector3(0.95, 0.82, 0.8));
    } else if (shape === "drop") {
      if (v.y > 0) {
        const k = 1 - 0.62 * Math.pow(v.y, 1.7);
        v.x *= k; v.z *= k; v.y *= 1.5;
      }
      v.multiplyScalar(0.88);
    } else {
      v.multiply(new THREE.Vector3(1.0, 0.92, 0.86));
      v.x *= 1 + 0.08 * v.y; // frijol ligeramente asimétrico
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function FurBody({ geometry, color, glow }: { geometry: THREE.BufferGeometry; color: string; glow: number }) {
  const mats = useMemo(
    () =>
      Array.from({ length: SHELLS }, (_, i) =>
        new THREE.ShaderMaterial({
          vertexShader: vert,
          fragmentShader: frag,
          uniforms: {
            uH: { value: i / (SHELLS - 1) },
            uLen: { value: FUR },
            uDensity: { value: 34 },
            uColor: { value: new THREE.Color(color) },
            uGlow: { value: 0 },
          },
        }),
      ),
    [color],
  );
  useFrame(() => mats.forEach((m) => (m.uniforms.uGlow.value += (glow - m.uniforms.uGlow.value) * 0.1)));
  return (
    <>
      {mats.map((m, i) => (
        <mesh key={i} geometry={geometry} material={m} />
      ))}
    </>
  );
}

/* ---------- Cara ---------- */
const eyeMat = new THREE.MeshPhysicalMaterial({ color: "#0d0f14", roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05 });
const whiteMat = new THREE.MeshBasicMaterial({ color: "#ffffff" });

function Eye({ x, happy, blink }: { x: number; happy: boolean; blink: React.RefObject<number> }) {
  const ref = useRef<THREE.Group>(null!);
  useFrame(() => {
    ref.current.scale.y = happy ? 1 : Math.max(0.08, 1 - (blink.current ?? 0));
  });
  return (
    <group ref={ref} position={[x, 0, 0]}>
      {happy ? (
        <mesh rotation={[0, 0, 0]} material={eyeMat}>
          <torusGeometry args={[0.1, 0.028, 10, 24, Math.PI]} />
        </mesh>
      ) : (
        <>
          <mesh material={eyeMat} scale={[1, 1.2, 0.6]}>
            <sphereGeometry args={[0.12, 24, 24]} />
          </mesh>
          <mesh material={whiteMat} position={[0.04, 0.06, 0.07]}>
            <sphereGeometry args={[0.032, 12, 12]} />
          </mesh>
        </>
      )}
    </group>
  );
}

function Mouth({ talking }: { talking: boolean }) {
  const open = useRef<THREE.Mesh>(null!);
  useFrame(({ clock }) => {
    if (open.current) open.current.scale.y = 0.35 + 0.65 * Math.abs(Math.sin(clock.elapsedTime * 14));
  });
  return talking ? (
    <mesh ref={open} material={eyeMat} scale={[1, 0.6, 0.4]}>
      <sphereGeometry args={[0.07, 16, 16]} />
    </mesh>
  ) : (
    <mesh material={eyeMat} rotation={[0, 0, Math.PI]}>
      <torusGeometry args={[0.07, 0.02, 8, 20, Math.PI]} />
    </mesh>
  );
}

/* ---------- Accesorios propios de cada agente ---------- */
function HardHat() {
  return (
    <group position={[0, 0.88, 0]} rotation={[0, 0, -0.12]}>
      <mesh>
        <sphereGeometry args={[0.6, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshPhysicalMaterial color="#ff8a1f" roughness={0.35} clearcoat={0.8} />
      </mesh>
      <mesh position={[0, 0.02, 0.1]}>
        <cylinderGeometry args={[0.78, 0.8, 0.05, 40]} />
        <meshPhysicalMaterial color="#ff8a1f" roughness={0.35} clearcoat={0.8} />
      </mesh>
      <mesh position={[0, 0.42, 0]}>
        <boxGeometry args={[0.12, 0.2, 0.9]} />
        <meshPhysicalMaterial color="#ff9d3f" roughness={0.4} />
      </mesh>
    </group>
  );
}

function Sprout() {
  const ref = useRef<THREE.Group>(null!);
  useFrame(({ clock }) => (ref.current.rotation.z = Math.sin(clock.elapsedTime * 1.6) * 0.12));
  const leaf = <meshStandardMaterial color="#2f9e4f" roughness={0.55} />;
  return (
    <group ref={ref} position={[0, 0.98, 0]}>
      <mesh position={[0, 0.16, 0]}>
        <cylinderGeometry args={[0.03, 0.04, 0.34, 10]} />
        {leaf}
      </mesh>
      <mesh position={[-0.17, 0.33, 0]} rotation={[0, 0, 0.7]} scale={[1, 0.42, 0.18]}>
        <sphereGeometry args={[0.2, 20, 16]} />
        {leaf}
      </mesh>
      <mesh position={[0.17, 0.36, 0]} rotation={[0, 0, -0.7]} scale={[1, 0.42, 0.18]}>
        <sphereGeometry args={[0.2, 20, 16]} />
        {leaf}
      </mesh>
    </group>
  );
}

function Bubbles({ color }: { color: string }) {
  const refs = useRef<THREE.Mesh[]>([]);
  useFrame(({ clock }) => {
    refs.current.forEach((m, i) => {
      if (!m) return;
      const t = (clock.elapsedTime * 0.35 + i / 4) % 1;
      m.position.set(Math.sin(i * 2.1 + t * 4) * 0.9, 0.4 + t * 1.6, Math.cos(i * 2.1) * 0.4);
      m.scale.setScalar(0.4 + t * 0.8);
      (m.material as THREE.MeshPhysicalMaterial).opacity = 0.55 * (1 - t);
    });
  });
  return (
    <>
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} ref={(m) => { if (m) refs.current[i] = m; }}>
          <sphereGeometry args={[0.09, 16, 16]} />
          <meshPhysicalMaterial color={color} transparent roughness={0.1} clearcoat={1} />
        </mesh>
      ))}
    </>
  );
}

/* ---------- Agente completo ---------- */
export interface PlushProps {
  agent: CrewAgent;
  position: [number, number, number];
  active: boolean;
  talking: boolean;
  happy: boolean;
  thinking: boolean;
  small?: boolean;
  onSelect: () => void;
  onHover: (on: boolean) => void;
}

const FACE_Z: Record<Shape, number> = { brick: 0.84 + FUR * 0.8, drop: 0.88 + FUR * 0.8, bean: 0.86 + FUR * 0.8 };

export function Plush({ agent, position, active, talking, happy, thinking, small, onSelect, onHover }: PlushProps) {
  const geometry = useMemo(() => makeShape(agent.shape), [agent.shape]);
  const root = useRef<THREE.Group>(null!);
  const body = useRef<THREE.Group>(null!);
  const blink = useRef(0);
  const nextBlink = useRef(1 + Math.random() * 3);
  const [hover, setHover] = useState(false);
  const seed = agent.step * 1.7;

  useFrame(({ clock, pointer }, dt) => {
    const t = clock.elapsedTime + seed;
    // Parpadeo
    nextBlink.current -= dt;
    if (nextBlink.current < 0) {
      blink.current = Math.min(1, blink.current + dt * 14);
      if (blink.current >= 1) { nextBlink.current = 2 + Math.random() * 3.5; }
    } else blink.current = Math.max(0, blink.current - dt * 10);

    const targetScale = active ? 0.88 : small ? 0.6 : 0.78;
    const s = THREE.MathUtils.lerp(root.current.scale.x, hover ? targetScale * 1.06 : targetScale, 0.1);
    root.current.scale.setScalar(s);
    root.current.position.z = THREE.MathUtils.lerp(root.current.position.z, position[2], 0.06);
    root.current.position.x = THREE.MathUtils.lerp(root.current.position.x, position[0], 0.06);

    // Movimiento: salto al hablar, balanceo en reposo, "pensando" gira la cabeza
    const hop = talking ? Math.abs(Math.sin(t * 7)) * 0.16 : happy ? Math.abs(Math.sin(t * 2.4)) * 0.12 : Math.sin(t * 1.6) * 0.05;
    body.current.position.y = hop;
    const squash = 1 + (talking ? Math.sin(t * 14) * 0.035 : Math.sin(t * 1.6) * 0.02);
    body.current.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
    const lookY = active ? pointer.x * 0.45 : thinking ? Math.sin(t * 3) * 0.4 : Math.sin(t * 0.6) * 0.15;
    const lookX = active ? -pointer.y * 0.2 : 0;
    body.current.rotation.y = THREE.MathUtils.lerp(body.current.rotation.y, lookY, 0.08);
    body.current.rotation.x = THREE.MathUtils.lerp(body.current.rotation.x, lookX, 0.08);
    body.current.rotation.z = hover ? Math.sin(t * 18) * 0.06 : THREE.MathUtils.lerp(body.current.rotation.z, 0, 0.1);
  });

  const fz = FACE_Z[agent.shape];
  const faceY = agent.shape === "drop" ? -0.05 : 0.08;

  return (
    <group ref={root} position={position}>
      <group
        ref={body}
        onClick={(e) => { e.stopPropagation(); onSelect(); }}
        onPointerOver={(e) => { e.stopPropagation(); setHover(true); onHover(true); document.body.style.cursor = "pointer"; }}
        onPointerOut={() => { setHover(false); onHover(false); document.body.style.cursor = ""; }}
      >
        <FurBody geometry={geometry} color={agent.color} glow={active ? 1 : hover ? 0.6 : 0} />
        <group position={[0, faceY, fz]}>
          <group position={[0, 0.12, 0]}>
            <Eye x={-0.24} happy={happy && !talking} blink={blink} />
            <Eye x={0.24} happy={happy && !talking} blink={blink} />
          </group>
          <group position={[0, -0.14, 0.02]}>
            <Mouth talking={talking} />
          </group>
          {/* mejillas */}
          <mesh position={[-0.42, -0.06, -0.04]} scale={[1, 0.6, 0.3]}>
            <sphereGeometry args={[0.09, 16, 16]} />
            <meshBasicMaterial color="#ff7a8a" transparent opacity={0.45} />
          </mesh>
          <mesh position={[0.42, -0.06, -0.04]} scale={[1, 0.6, 0.3]}>
            <sphereGeometry args={[0.09, 16, 16]} />
            <meshBasicMaterial color="#ff7a8a" transparent opacity={0.45} />
          </mesh>
        </group>
        {agent.id === "metra" && <HardHat />}
        {agent.id === "verdi" && <Sprout />}
        {agent.id === "huella" && <Bubbles color={agent.color} />}
      </group>
      <Html position={[0, -1.25, 0]} center style={{ pointerEvents: "none" }}>
        <div className={`tag3d ${active ? "on" : ""}`} style={{ ["--c" as string]: agent.color }}>
          {agent.name}
          {thinking && active ? " · pensando…" : ""}
        </div>
      </Html>
    </group>
  );
}
