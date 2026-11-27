@echo off
rem Abre o app Estudos no navegador usando um servidor local (necessario para o modo offline e para carregar o conteudo).
cd /d "%~dp0"
echo Abrindo Estudos em http://localhost:8765  (feche esta janela para encerrar)
start "" http://localhost:8765/
python -m http.server 8765 --bind 127.0.0.1
if errorlevel 1 (
  echo.
  echo Nao foi possivel iniciar o servidor. Verifique se o Python esta instalado.
  pause
)
