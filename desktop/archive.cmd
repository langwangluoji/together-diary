@echo off
setlocal
cd /d "%~dp0.."
if exist "%~dp0runtime\node.exe" (
  "%~dp0runtime\node.exe" "%~dp0cli.mjs" %*
) else (
  node "%~dp0cli.mjs" %*
)
if not "%~1"=="watch" pause
