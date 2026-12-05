@echo off
REM CarbonoCero - arranque local en Windows (requiere Node.js 20 o superior)
cd /d "%~dp0"
where node >nul 2>nul || (echo Instala Node.js 20+ desde https://nodejs.org y vuelve a ejecutar. & pause & exit /b 1)
if not exist node_modules (
  echo Instalando dependencias, primera vez...
  call npm install || (pause & exit /b 1)
)
echo Ejecutando pruebas unitarias...
call npm test || (echo Algunas pruebas fallaron. & pause)
echo Compilando...
call npm run build || (pause & exit /b 1)
start "" http://localhost:3000
echo App en http://localhost:3000  (Ctrl+C para detener)
call npm start
