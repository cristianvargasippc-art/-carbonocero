"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CREW, agentById, stageFromPath, type AgentId } from "@/lib/crew";
import { guideFor } from "@/lib/guide";
import { useFlow } from "./FlowProvider";

const Scene = dynamic(() => import("@/components/three/Scene"), {
  ssr: false,
  loading: () => <div className="stage-loading">Despertando al equipo…</div>,
});

function useTypewriter(text: string, speed = 16) {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { setN(text.length); return; }
    const id = setInterval(() => setN((x) => (x >= text.length ? (clearInterval(id), x) : x + 2)), speed);
    return () => clearInterval(id);
  }, [text, speed]);
  return { shown: text.slice(0, n), typing: n < text.length, skip: () => setN(text.length) };
}

export function Shell({ children }: { children: React.ReactNode }) {
  const flow = useFlow();
  const path = usePathname();
  const router = useRouter();
  const stage = stageFromPath(path);
  const [hoverAgent, setHoverAgent] = useState<AgentId | null>(null);

  const base = guideFor(stage, flow);
  const hovered = hoverAgent && (stage === 0 || hoverAgent !== base.agent) ? agentById(hoverAgent) : null;
  const line = hovered ? { agent: hovered.id, text: hovered.hello, actions: [{ label: `Ir con ${hovered.name} →`, href: hovered.href }] } : base;
  const { shown, typing, skip } = useTypewriter(line.text);
  const speaker = line.agent === "crew" ? null : agentById(line.agent);

  const doneStep = (step: number) =>
    step === 1 ? !!flow.data : step === 2 ? !!flow.data && stage === 3 :!!flow.data && flow.data.optimization.co2SavedKg > 0 && stage === 3;

  return (
    <main className="wrap">
      <header className="top">
        <Link href="/" className="brand">
          <h1>Carbono<span>Cero</span> · EcoLicitación AI</h1>
        </Link>
        <div className="top-links">
          {flow.data?.provenance?.fx.live && <span className="badge ok">● Tipo de cambio en vivo</span>}
          {flow.data?.provider && (
            <span className={`badge ${!flow.data.provider.startsWith("Modo") ? "ok" : ""}`}>Motor: {flow.data.provider}</span>
          )}
          <Link className="btn" href="/jurado">Para el jurado</Link>
        </div>
      </header>

      <nav className="crew-nav" aria-label="Etapas">
        {CREW.map((a) => (
          <Link key={a.id} href={a.href} className={`crew-step ${stage === a.step ? "on" : ""} ${doneStep(a.step) ? "done" : ""}`}
            style={{ ["--c" as string]: a.color }} aria-current={stage === a.step ? "step" : undefined}>
            <span className="dot">{doneStep(a.step) && stage !== a.step ? "✓" : a.step}</span>
            <span><b>{a.name}</b><small>{a.verb}</small></span>
          </Link>
        ))}
      </nav>

      <section className="stage" aria-label="Escena 3D del equipo">
        <div className="stage-canvas">
          <Scene
            stage={stage}
            flow={flow}
            talking={typing}
            onAgent={(id) => router.push(agentById(id).href)}
            onHoverAgent={setHoverAgent}
            onPickRow={(row) => document.getElementById(`row-${row}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
          />
        </div>
        <div className="bubble" style={{ ["--c" as string]: speaker?.color ?? "var(--accent)" }} onClick={skip} aria-live="polite">
          <div className="who">
            {speaker ? <><i />{speaker.name}<small>{speaker.role}</small></> : <><i />Equipo CarbonoCero</>}
          </div>
          <p>{shown}<span className={`caret ${typing ? "" : "off"}`} aria-hidden>▍</span></p>
          {!typing && line.actions.length > 0 && (
            <div className="row">
              {line.actions.map((a) => (
                <Link key={a.href} href={a.href} className={`btn ${"primary" in a && a.primary ? "primary" : ""}`}>{a.label}</Link>
              ))}
            </div>
          )}
        </div>
        <span className="stage-hint">Arrastra para girar · toca a un agente</span>
      </section>

      {children}
    </main>
  );
}
