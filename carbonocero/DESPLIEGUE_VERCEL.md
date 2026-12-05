# Guía de despliegue en Vercel (plan Hobby, gratis)

Tiempo estimado: 10–15 minutos. Resultado: una URL pública `https://<tu-proyecto>.vercel.app` con la app completa.

## 0. Antes de empezar

- Cuenta de **GitHub** y cuenta de **Vercel** (entra en vercel.com con "Continue with GitHub").
- **Node.js 20 o superior** y **Git** instalados (solo para probar en tu PC).
- Tus claves de IA a mano (opcionales; sin ellas la app funciona en modo determinista):
  - **Gemini:** https://aistudio.google.com/apikey
  - **NVIDIA NIM:** https://build.nvidia.com → abre un modelo (p. ej. *llama-3.3-70b-instruct*) → **Get API Key** (empieza con `nvapi-`)
  - **Claude** (opcional, de pago por uso): https://console.anthropic.com → API Keys

## 1. Probar en tu PC (VS Code)

```powershell
npm install
copy .env.example .env      # si aún no existe; luego pega tus claves en .env
npm run dev                 # http://localhost:3000
```

En VS Code también puedes usar **Ejecutar y depurar → "CarbonoCero: dev"** o **Terminal → Ejecutar tarea**.

Verifica antes de subir:

```powershell
npm test                    # 59 pruebas unitarias
npm run build               # debe terminar en "Compiled successfully"
```

Con el servidor en marcha (`npm start` después de `npm run build`, o `npm run dev`), en otra terminal:

```powershell
node scripts/api-smoke.mjs
```

En `http://localhost:3000/jurado` revisa **Motor IA**: debe decir `Gemini → NVIDIA (respaldo automático)`.

## 2. Subir el código a GitHub (sin claves)

`.env` ya está en `.gitignore`, así que **no se sube**. Compruébalo antes del primer commit.

```powershell
git init
git add .
git status                  # .env NO debe aparecer en la lista
git commit -m "CarbonoCero: versión para ConstruThon"
```

Crea un repositorio **vacío** en github.com (sin README) y súbelo:

```powershell
git branch -M main
git remote add origin https://github.com/<tu-usuario>/carbonocero.git
git push -u origin main
```

> Si alguna vez subiste una clave por error, **revócala** en el panel del proveedor y crea otra. Borrarla del repo no basta.

## 3. Crear el proyecto en Vercel

1. En vercel.com → **Add New… → Project**.
2. **Import** el repositorio `carbonocero`.
3. Vercel detecta **Next.js** solo. No cambies *Build Command* (`next build`) ni *Output Directory*.
4. Si el repo tiene la app dentro de una subcarpeta, indica esa carpeta en **Root Directory**.
5. Antes de **Deploy**, abre **Environment Variables** (paso 4).

## 4. Variables de entorno (las claves)

En **Settings → Environment Variables** (o en la pantalla de importación), agrega cada una para **Production** y **Preview**:

| Nombre | Valor | ¿Obligatoria? |
|---|---|---|
| `GEMINI_API_KEY` | tu clave de Gemini | recomendada |
| `NVIDIA_API_KEY` | tu clave `nvapi-...` | recomendada (respaldo) |
| `LLM_ORDER` | `gemini,nvidia,claude` | opcional (este es el orden por defecto) |
| `GEMINI_MODEL` | `gemini-2.5-flash` | opcional |
| `NVIDIA_MODEL` | `meta/llama-3.3-70b-instruct` | opcional |
| `ANTHROPIC_API_KEY` | tu clave de Claude | opcional |
| `ANTHROPIC_MODEL` | `claude-haiku-5-5` | opcional |
| `LLM_TIMEOUT_MS` | `20000` | opcional |

Reglas de seguridad:

- **Nunca** pongas `NEXT_PUBLIC_` delante de estas variables: ese prefijo las enviaría al navegador.
- Marca las claves como **Sensitive** si Vercel lo ofrece.
- Si cambias una variable después de desplegar, haz **Redeploy** para que se aplique.

Pulsa **Deploy**. La primera compilación tarda 1–3 minutos.

## 5. Verificar el despliegue

1. Abre `https://<tu-proyecto>.vercel.app/jurado`. Debe mostrar:
   - **Tipo de cambio: En vivo**
   - **Motor IA:** `Gemini → NVIDIA (respaldo automático)`
2. Prueba el flujo completo: **Metra** (Texto o WhatsApp → *Usar un ejemplo* → *Estructurar con el agente*) → **Huella** (plano 2D y maqueta 3D) → **Verdi** (*Optimizado*, descarga de la carta PDF).
3. Desde tu PC, corre la prueba de API contra producción:

```powershell
node scripts/api-smoke.mjs https://<tu-proyecto>.vercel.app
```

4. Estado de la cadena de IA (qué proveedor está en pausa por límite):
   `https://<tu-proyecto>.vercel.app/api/status` → campo `ai.chain`.

## 6. Cómo funciona el respaldo entre proveedores

- Cada solicitud de IA prueba los proveedores en el orden de `LLM_ORDER`.
- Si uno responde **429** (límite de uso), **5xx**, tarda más de `LLM_TIMEOUT_MS` o devuelve un JSON inválido, se pasa al siguiente **en la misma solicitud**.
- El que falló queda en pausa: **60 s** si fue límite, **10 min** si la clave es inválida (401/403), **15 s** en otros errores. La pausa vive en la memoria de cada instancia de Vercel.
- Si todos fallan, la app sigue en **modo determinista**: los cálculos de CO₂ y costo no cambian, porque nunca dependen de la IA.
- Las rutas con IA (`/api/extract`, `/api/ingest`, `/api/letter`) tienen `maxDuration = 60` s para dar tiempo a recorrer la cadena.

## 7. Problemas frecuentes

| Síntoma | Causa probable | Solución |
|---|---|---|
| Motor IA dice "Modo determinista" | Faltan variables o no hiciste Redeploy | Revisa *Settings → Environment Variables* y haz Redeploy |
| `ai.chain` muestra NVIDIA en pausa 600 s | Clave NVIDIA inválida o sin permisos | Genera otra clave en build.nvidia.com |
| Gemini siempre en pausa 60 s | Llegaste al límite gratuito por minuto o por día | Normal: NVIDIA responde mientras tanto |
| Error 504 en la carta | La cadena completa tardó más de 60 s | Baja `LLM_TIMEOUT_MS` a `12000` |
| La build falla en Vercel | Versión de Node | *Settings → General → Node.js Version*: 20.x o 22.x |
| Google Sheets no sincroniza | La hoja no es pública | Compártela como "Cualquier persona con el enlace: lector" o publícala en la web |

## 8. Dominio y entrega (opcional)

- **Settings → Domains** para añadir un dominio propio.
- Para el jurado, entrega la URL de producción, el enlace al repositorio de GitHub y `USO_DE_IA.md` (art. 7.3 de las bases).
