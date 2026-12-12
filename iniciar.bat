@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Iniciando Calculadora de CRG e Integralizacao UFPA (Offline)...
python app.py
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo Erro ao iniciar o servidor Python. Verifique se o Python e as dependencias estao instalados:
    echo   pip install -r requirements.txt
    pause
)
