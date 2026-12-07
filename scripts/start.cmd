@echo off
rem Production start on Windows: build when the source changed, then serve the build.
cd /d "%~dp0.."
where node >nul 2>nul
if errorlevel 1 (
  echo RightRoom-3D: Node 22 or newer is needed. See https://nodejs.org/ 1>&2
  exit /b 1
)
node scripts\start.mjs %*
