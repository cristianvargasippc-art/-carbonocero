# CarbonoCero · EcoLicitación AI

Agentes de IA que **avisan, recomiendan y guían** para bajar el carbono incorporado de un presupuesto de obra en **Latinoamérica** (13 países). Cada número dice de dónde sale y la decisión final es de la persona.

| Etapa | Agente | Ruta | Qué hace |
|---|---|---|---|
| 1 | **Metra** · Extractor | `/extraer` | Recibe datos por 4 vías, normaliza unidades por país (bolsas de 25 / 42,5 / 50 kg, varillas, `1.234,56` o `1,234.56`) y asigna cada renglón a un material del catálogo (reglas → similitud → Gemini opcional → revisión humana). |
| 2 | **Huella** · Simulador | `/simular` | kgCO₂e = kg × factor (determinista y trazable), costo según el presupuesto, **plano 2D y maqueta 3D** del edificio con el carbono por estructura, muros, vanos y acabados, intensidad kgCO₂e/m². |
| 3 | **Verdi** · Sustitutor | `/sustituir` | Propone las sustituciones de mayor ahorro, el edificio "se pone verde" en plano y maqueta, recalcula CO₂ y costo y genera la carta técnica en PDF con las normas del país. |

Ficha para el jurado (rúbrica, uso de IA, estado en vivo): `/jurado`.

## Datos siempre actualizados (sin depender de un archivo)

1. **Archivo** CSV/XLSX con cualquier formato regional.
2. **Google Sheets en vivo**: pega el enlace de una hoja compartida o publicada; se sincroniza cada 30 s mientras la pestaña está visible y conserva tus decisiones. Solo se aceptan URL de `docs.google.com` (protección SSRF), con límite de 2 MB y 10 s.
3. **Texto o WhatsApp**: el agente de captura convierte un pedido en texto libre en renglones (Gemini si hay clave; si no, analizador determinista que entiende toneladas, millares, bolsas, m³…).
4. **Estimar por m²**: sin metrado, Metra estima cantidades con ratios referenciales por tipología (vivienda, colegio, edificio), área y pisos.

El **tipo de cambio** se consulta en vivo (open.er-api.com, caché de 6 h, respaldo local) y la tipología, pisos y área del plano se deducen del presupuesto, editables por la persona.

## Correr local

Abre la carpeta en **VS Code** (trae tareas y configuraciones de ejecución en `.vscode/`):

```bash
npm install
npm run dev                    # http://localhost:3000  (o "Ejecutar y depurar → CarbonoCero: dev")
npm test                       # 59 pruebas unitarias
npm run build && npm start     # versión de producción (o doble clic en INICIAR.cmd)
node scripts/api-smoke.mjs     # 19 pruebas de API contra el servidor en marcha
```

## IA con respaldo automático (opcional)

Pega tus claves en `.env` (plantilla en `.env.example`): `GEMINI_API_KEY`, `NVIDIA_API_KEY` y, si quieres, `ANTHROPIC_API_KEY`. La app las usa en el orden de `LLM_ORDER` (por defecto Gemini → NVIDIA → Claude): si uno llega a su límite (429), falla o tarda, pasa al siguiente en la misma solicitud y deja al primero en pausa. Las claves viven solo en el servidor y `.env` está en `.gitignore`. Sin claves, la app funciona en **modo determinista**: los cálculos son idénticos; cambian la clasificación de renglones dudosos, la captura de texto libre y la redacción de la carta. Detalle en [USO_DE_IA.md](USO_DE_IA.md).

## Desplegar gratis (Vercel)

Guía paso a paso en [DESPLIEGUE_VERCEL.md](DESPLIEGUE_VERCEL.md).

## Datos

- `data/catalog.json`: 19 materiales con factor, fuente, alias y conversiones; 5 alternativas.
- `data/countries.json`: moneda, bolsa de cemento, largo de varilla, separador decimal y normas por país.
- `public/demo/`: presupuestos de prueba (Perú, México, Chile en CSV; Colombia en XLSX). Solo datos ficticios o públicos.

**Aviso:** los factores son valores de referencia (ICE v3, EU CBAM, Climatiq) y los planos son esquemas de anteproyecto generados para ubicar el carbono; no reemplazan el plano del proyectista ni las EPD de los proveedores.
