@echo off
chcp 65001 >nul
rem Compila o rage-tool (ponte para o CodeWalker.Core) em tools\bin\rage-tool.exe.
rem Precisa do .NET 8 SDK: https://dotnet.microsoft.com/download/dotnet/8.0
cd /d "%~dp0"

set DOTNET=dotnet
if exist "%LOCALAPPDATA%\Microsoft\dotnet\dotnet.exe" set DOTNET="%LOCALAPPDATA%\Microsoft\dotnet\dotnet.exe"

set DOTNET_CLI_TELEMETRY_OPTOUT=1
set DOTNET_NOLOGO=1
%DOTNET% publish rage-tool\rage-tool.csproj -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -o bin
if errorlevel 1 (
  echo [ERRO] Falha ao compilar. Confira se o .NET 8 SDK esta instalado.
  pause
  exit /b 1
)
echo.
echo Pronto: tools\bin\rage-tool.exe
pause
