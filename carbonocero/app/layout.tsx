import type { Metadata } from "next";
import { JetBrains_Mono, Poppins } from "next/font/google";
import "./globals.css";

// Tipografía única Poppins (400 texto · 500 controles · 800 títulos) + mono para cifras técnicas
const sans = Poppins({ subsets: ["latin"], weight: ["400", "500", "600", "800"], variable: "--font-sans" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "CarbonoCero · EcoLicitación AI",
  description: "Agentes de IA que miden y reducen el carbono incorporado de presupuestos de obra en Latinoamérica, con planos y carta técnica",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
