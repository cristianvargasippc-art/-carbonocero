# CarbonoCero · EcoLicitación AI

Agentes de IA que **avisan, recomiendan y guían** para bajar el carbono incorporado de un presupuesto de obra en **Latinoamérica** (13 países). Cada número dice de dónde sale y la decisión final siempre es de la persona.

> El código de la aplicación vive en la carpeta [`carbonocero/`](carbonocero/). Esta es la raíz del repositorio para el hackathon; toda la documentación detallada (instalación, variables de entorno, despliegue y uso de IA) está dentro de esa carpeta.

## Estructura del repositorio

```
HACKATHON/
└── carbonocero/        ← aplicación Next.js (el proyecto en sí)
    ├── app/             páginas y rutas de API
    ├── lib/              lógica de negocio y capa de IA con respaldo automático
    ├── data/             catálogo de materiales y países
    ├── public/demo/     presupuestos de ejemplo
    ├── README.md         documentación completa del proyecto
    ├── DESPLIEGUE_VERCEL.md   guía paso a paso para desplegar en Vercel
    └── USO_DE_IA.md      cómo y dónde se usa la IA (para el jurado)
```

## Agentes

| Etapa | Agente | Ruta | Qué hace |
|---|---|---|---|
| 1 | **Metra** · Extractor | `/extraer` | Recibe datos por 4 vías, normaliza unidades por país y asigna cada renglón a un material del catálogo (reglas → similitud → IA opcional → revisión humana). |
| 2 | **Huella** · Simulador | `/simular` | kgCO₂e = kg × factor (determinista y trazable), costo según el presupuesto, plano 2D y maqueta 3D del edificio. |
| 3 | **Verdi** · Sustitutor | `/sustituir` | Propone las sustituciones de mayor ahorro, recalcula CO₂ y costo, y genera la carta técnica en PDF. |

Ficha para el jurado (rúbrica, uso de IA, estado en vivo): `/jurado`.

## Inicio rápido

```bash
cd carbonocero
npm install
copy .env.example .env     # pega tus claves de IA (opcional, ver abajo)
npm run dev                # http://localhost:3000
```

Ver instrucciones completas, pruebas y despliegue en [`carbonocero/README.md`](carbonocero/README.md).

## IA con respaldo automático

La app usa una cadena de proveedores configurable (`LLM_ORDER`, por defecto `gemini,nvidia,claude`): si uno falla, llega a su límite o tarda, pasa al siguiente en la misma solicitud. Sin ninguna clave configurada, la app funciona igual en **modo determinista** (los cálculos de CO₂ y costo nunca dependen de la IA). Detalle completo en [`carbonocero/USO_DE_IA.md`](carbonocero/USO_DE_IA.md).

## Desplegar en Vercel

Guía paso a paso en [`carbonocero/DESPLIEGUE_VERCEL.md`](carbonocero/DESPLIEGUE_VERCEL.md). Punto clave: al importar el repositorio en Vercel, configura **Root Directory = `carbonocero`**, ya que la aplicación vive en esa subcarpeta.
