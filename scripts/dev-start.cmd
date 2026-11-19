@echo off
cd /d "%~dp0.."

echo ==> git checkout main
git checkout main
if errorlevel 1 exit /b 1
echo ==> git pull
git pull
if errorlevel 1 exit /b 1
echo ==> pnpm install
call pnpm install
if errorlevel 1 exit /b 1
echo ==> pnpm build
call pnpm build
if errorlevel 1 exit /b 1
echo ==> pnpm dev
call pnpm dev
if errorlevel 1 exit /b 1
