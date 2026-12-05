"use client";

import { useEffect } from "react";
import * as THREE from "three";
import { Canvas, useThree } from "@react-three/fiber";
import { ContactShadows, OrbitControls } from "@react-three/drei";
import { CREW, type AgentId } from "@/lib/crew";
import type { FlowState } from "@/components/flow/FlowProvider";
import { Plush } from "./Plush";
import { CarbonBars, ItemBlocks, Sheet } from "./DataViz";

export interface SceneProps {
  stage: 0 | 1 | 2 | 3;
  flow: FlowState;
  talking: boolean;
  onAgent: (id: AgentId) => void;
  onHoverAgent: (id: AgentId | null) => void;
  onPickRow: (row: number) => void;
}

function World({ stage, flow, talking, onAgent, onHoverAgent, onPickRow }: SceneProps) {
  const { size, camera } = useThree();
  const aspect = size.width / size.height;
  const narrow = size.width < 560;
  const k = 1;
  // Encaja la escena: acerca o aleja la cámara según el ancho disponible
  useEffect(() => {
    const target = new THREE.Vector3(0, 0.7, 0);
    const fov = ((camera as THREE.PerspectiveCamera).fov * Math.PI) / 180;
    const need = narrow ? 6 : 8.2;
    const d = THREE.MathUtils.clamp(need / (2 * Math.tan(fov / 2) * aspect), 6.2, 13);
    const dir = camera.position.clone().sub(target).normalize();
    camera.position.copy(target).addScaledVector(dir, d);
  }, [aspect, narrow, camera]);
  const data = flow.data;
  const sim = data?.simulation;
  const opt = data?.optimization;
  const spread = narrow ? 1.9 : 2.6;

  const done = {
    metra: !!data,
    huella: !!sim && stage >= 2,
    verdi: !!opt && opt.co2SavedKg > 0 && stage === 3,
  };

  // Con datos en escena, el agente activo se para al lado de su visualización y los demás esperan atrás
  const hasViz = (stage === 1 && !!data) || (stage >= 2 && !!sim);
  const vizHalf = stage === 1 ? 1.4 : narrow ? 1.75 : 2.3;
  const vizX = hasViz ? (narrow ? 0.55 : 0.75) : 0;
  const posFor = (i: number, active: boolean): [number, number, number] => {
    if (!hasViz) return [(i - 1) * spread, 0.95, active ? -0.8 : -1.7];
    if (active) return [vizX - vizHalf - (narrow ? 0.85 : 1.05), 0.95, 0.6];
    const back = CREW.filter((_, j) => j !== stage - 1).findIndex((x) => x === CREW[i]);
    return [(back === 0 ? -1 : 1) * (narrow ? 1.3 : 1.7), 0.95, -3.3];
  };

  return (
    <group scale={k}>
      {CREW.map((a, i) => {
        const active = stage === 0 ? false : a.step === stage;
        return (
          <Plush
            key={a.id}
            agent={a}
            position={posFor(i, active)}
            active={active || (stage === 0 && talking && i === 1)}
            talking={talking && (active || stage === 0)}
            thinking={!!flow.busy && active}
            small={hasViz && !active}
            happy={done[a.id] && !flow.busy}
            onSelect={() => onAgent(a.id)}
            onHover={(on) => onHoverAgent(on ? a.id : null)}
          />
        );
      })}

      {stage === 1 && !data && <Sheet busy={!!flow.busy} x={narrow ? -0.9 : -1.35} />}
      <group position={[vizX, 0, 0]}>
        {stage === 1 && data && <ItemBlocks items={data.items} onPick={onPickRow} />}
        {(stage === 2 || stage === 3) && sim && opt && (
          <CarbonBars sim={sim} opt={opt} stage={stage} narrow={narrow} accent="#9b7cf6" onToggle={flow.toggleSub} />
        )}
      </group>

      <ContactShadows position={[0, 0, -0.3]} opacity={0.35} scale={12} blur={2.6} far={3} />
    </group>
  );
}

export default function Scene(props: SceneProps) {
  return (
    <Canvas camera={{ position: [0, 2.5, 7.4], fov: 38 }} dpr={[1, 2]} gl={{ antialias: true, alpha: true }}>
      <ambientLight intensity={0.7} />
      <directionalLight position={[3, 6, 5]} intensity={1.6} />
      <directionalLight position={[-4, 3, -2]} intensity={0.5} color="#bcd7ff" />
      <World {...props} />
      <OrbitControls
        makeDefault enablePan={false} enableZoom={false} target={[0, 0.7, 0]}
        minPolarAngle={0.75} maxPolarAngle={1.45} minAzimuthAngle={-0.7} maxAzimuthAngle={0.7}
        enableDamping dampingFactor={0.08}
      />
    </Canvas>
  );
}
