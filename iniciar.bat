@echo off
setlocal
chcp 65001 >nul
title Foxy Auto Converter
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Instale o Node.js 22.13 ou mais recente em https://nodejs.org
  pause
  exit /b 1
)
if not exist "node_modules\@fontsource-variable\outfit\files\outfit-latin-wght-normal.woff2" (
  echo Instalando dependencias...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo Nao foi possivel instalar as dependencias.
    pause
    exit /b 1
  )
)
echo Mantenha esta janela aberta enquanto usa o site.
node src\index.js --abrir
if errorlevel 1 pause
