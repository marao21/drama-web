@echo off
rem Abre o painel do MovDrama: sobe o servidor local e o navegador.
cd /d "%~dp0"
start "" http://localhost:4100
node painel\servidor.js
pause
