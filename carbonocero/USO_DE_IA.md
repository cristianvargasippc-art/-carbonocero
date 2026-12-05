# Uso de IA en CarbonoCero (art. 7.3 de las bases)

## Qué IA se usa

Una cadena de proveedores con **respaldo automático**, llamada **solo desde el servidor** (rutas `/api/*` de Next.js, código en `lib/llm.ts`). Las claves están en `.env` (ignorado por git) o en las variables de entorno de Vercel; nunca llegan al navegador ni al repositorio.

1. **Google Gemini** (`gemini-2.5-flash`, capa gratuita) · `GEMINI_API_KEY`
2. **NVIDIA NIM** (`meta/llama-3.3-70b-instruct`, API compatible con OpenAI) · `NVIDIA_API_KEY`
3. **Claude Haiku 5.5** (`claude-haiku-5-5`, opcional, SDK oficial de Anthropic) · `ANTHROPIC_API_KEY`

Si un proveedor llega a su límite (429), falla o tarda, se usa el siguiente en la misma solicitud. Todas las respuestas se validan con el mismo esquema (zod) antes de usarse. Sin claves, todo funciona en **modo determinista** (reglas y similitud de texto). `/api/status` muestra la cadena y qué proveedor está en pausa.

## Qué hace la IA y qué no

| Tarea | Con IA | Sin IA | Dónde corre |
|---|---|---|---|
| Clasificar renglones dudosos del presupuesto | La IA propone el material; la persona confirma (marcado "revisar") | Reglas + similitud; lo dudoso queda para revisión humana | Servidor (`lib/llm.ts`, `lib/agents/extractor.ts`) |
| Estructurar texto libre o WhatsApp en metrados | La IA devuelve JSON validado (descripción, unidad, cantidad, precio) | Analizador determinista (`lib/capture.ts`) | Servidor (`/api/ingest`) |
| Redactar la carta de justificación técnica | La IA redacta con los números ya calculados | Plantilla fija | Servidor (`/api/letter`) |
| **Calcular CO₂e y costo** | **Nunca** | kg × factor del catálogo, siempre determinista | Servidor (`lib/agents/simulator.ts`) |
| Elegir sustituciones | **Nunca** | Catálogo con norma y factor de cada alternativa | Servidor (`lib/agents/substitutor.ts`) |

La IA no inventa cifras: cada resultado de la pantalla muestra su fuente (factor y referencia, tipo de cambio con fecha, motor usado) y la persona decide qué sustituciones aplicar.

## Datos

Solo datos de prueba o públicos: presupuestos ficticios en `public/demo/`, factores de emisión de fuentes públicas (ICE v3, EU CBAM, Climatiq) y tipo de cambio de open.er-api.com. No se guardan datos personales; el estado de la sesión vive en el `sessionStorage` del navegador.
