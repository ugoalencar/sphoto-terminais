@echo off
REM remover-definitivo.bat
REM Remove completamente o sistema do terminal
REM ATENÇÃO: Esta operacao e IRREVERSIVEL
REM Faz backup antes de deletar

setlocal enabledelayedexpansion

color 0C
cls

echo.
echo ╔═══════════════════════════════════════════════════════════╗
echo ║              REMOCAO DEFINITIVA DO SISTEMA                ║
echo ║                   !!! ATENCAO !!!                         ║
echo ║            Esta operacao NAO PODE SER DESFEITA            ║
echo ╚═══════════════════════════════════════════════════════════╝
echo.

REM Verificar confirmação dupla
set /p confirm1="Tem CERTEZA? Digite 'SIM' para confirmar: "
if /I not "%confirm1%"=="SIM" (
    echo Operacao CANCELADA
    pause
    exit /b
)

echo.
set /p confirm2="Ultima confirmacao. Digite 'REMOVER' para continuar: "
if /I not "%confirm2%"=="REMOVER" (
    echo Operacao CANCELADA
    pause
    exit /b
)

echo.
echo PROCESSANDO REMOCAO...
echo.

REM 1. Parar todos os serviços
echo [Servicos] Parando aplicacoes...
taskkill /F /IM node.exe >nul 2>&1
taskkill /F /IM java.exe >nul 2>&1
taskkill /F /IM simplusCamera.exe >nul 2>&1
echo ✓ Servicos parados

REM 2. Fazer backup final (oferece oportunidade de recuperação)
echo [Backup] Fazendo backup final antes da remocao...
set timestamp=%date:~10,4%%date:~4,2%%date:~7,2%_%time:~0,2%%time:~3,2%%time:~6,2%
set backupfinal=D:\syndi_qa_BACKUP_REMOCAO_%timestamp%

if not exist "%backupfinal%" mkdir "%backupfinal%"

echo  - Arquivos do sistema...
xcopy "D:\syndi_qa" "%backupfinal%\syndi_qa\" /E /I /Y >nul 2>&1

echo  - Dados DESTINO...
xcopy "D:\syndi_qa\DESTINO" "%backupfinal%\DESTINO\" /E /I /Y >nul 2>&1

echo  - Dados OCR...
xcopy "C:\Cadastro\OCR" "%backupfinal%\OCR\" /E /I /Y >nul 2>&1

echo ✓ Backup final criado: %backupfinal%

REM 3. Remover repositório Git
echo [Git] Removendo histórico Git...
rmdir /S /Q "D:\syndi_qa\.git" >nul 2>&1
echo ✓ Repositorio removido

REM 4. Remover pasta de configuração local
echo [Config] Removendo configuracoes locais...
del /Q "D:\syndi_qa\.controle-cache.json" >nul 2>&1
del /Q "D:\syndi_qa\.bloqueado" >nul 2>&1
del /Q "D:\syndi_qa\caminhos-locais.json" >nul 2>&1

REM 5. Registrar remoção
echo [Log] Registrando remocao...
(
    echo SISTEMA REMOVIDO
    echo Timestamp: %date% %time%
    echo Backup disponivel em: %backupfinal%
) > "D:\syndi_qa\.removido"

echo ✓ Sistema preparado para remocao

REM 6. Remover pasta principal (E TUDO DENTRO)
echo.
echo [Remocao] Deletando pasta do sistema...
echo   D:\syndi_qa
timeout /t 3 /nobreak

rmdir /S /Q "D:\syndi_qa" >nul 2>&1

if exist "D:\syndi_qa" (
    echo.
    echo ✗ ERRO: Nao foi possivel remover a pasta
    echo Tente remover manualmente: D:\syndi_qa
    echo Backup disponivel em: %backupfinal%
) else (
    echo ✓ Sistema removido com sucesso
)

echo.
echo ╔═══════════════════════════════════════════════════════════╗
echo ║              REMOCAO CONCLUIDA                            ║
echo ║                                                           ║
echo ║ Backup final salvo em:                                    ║
echo ║ %backupfinal%
echo ║                                                           ║
echo ║ Essa pasta pode ser recuperada se necessario              ║
echo ╚═══════════════════════════════════════════════════════════╝
echo.
pause
