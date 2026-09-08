@echo off
REM bloquear-sistema.bat
REM Pausa o sistema preservando todos os dados
REM Executado automaticamente quando controle-sistema.json muda para status "bloqueado"

setlocal enabledelayedexpansion

color 0E
cls

echo.
echo ╔═══════════════════════════════════════════════════════════╗
echo ║                 BLOQUEIO DO SISTEMA                       ║
echo ║         Todos os dados serao preservados                  ║
echo ╚═══════════════════════════════════════════════════════════╝
echo.

REM 1. Fazer backup dos dados críticos
echo [Backup] Fazendo backup de dados criticos...
set timestamp=%date:~10,4%%date:~4,2%%date:~7,2%_%time:~0,2%%time:~3,2%%time:~6,2%
set backupdir=D:\syndi_qa\backup-bloqueio-%timestamp%

if not exist "%backupdir%" mkdir "%backupdir%"

echo  - Copiando DESTINO...
xcopy "D:\syndi_qa\DESTINO" "%backupdir%\DESTINO\" /E /I /Y >nul 2>&1

echo  - Copiando OCR...
xcopy "C:\Cadastro\OCR" "%backupdir%\OCR\" /E /I /Y >nul 2>&1

echo  - Copiando controle-legado.json...
copy "D:\syndi_qa\DESTINO\controle-legado.json" "%backupdir%\" >nul 2>&1

echo ✓ Backup criado em: %backupdir%
echo.

REM 2. Parar serviços
echo [Serviços] Parando aplicacoes...
taskkill /F /IM node.exe >nul 2>&1
echo  - Node.js parado
taskkill /F /IM java.exe >nul 2>&1
echo  - Java parado
taskkill /F /IM simplusCamera.exe >nul 2>&1
echo  - Camera parado

REM 3. Salvar status em arquivo local
echo [Status] Registrando bloqueio...
(
    echo SISTEMA BLOQUEADO
    echo Timestamp: %date% %time%
    echo Backup: %backupdir%
) > "D:\syndi_qa\.bloqueado"

echo.
echo ╔═══════════════════════════════════════════════════════════╗
echo ║                 SISTEMA BLOQUEADO COM SUCESSO             ║
echo ╚═══════════════════════════════════════════════════════════╝
echo.
echo Dados preservados em:
echo   - Backup: %backupdir%
echo   - DESTINO: D:\syndi_qa\DESTINO (intacto)
echo.
echo Para reativar, o administrador deve atualizar controle-sistema.json
echo no GitHub para status "liberado" e reiniciar o sistema.
echo.
pause
