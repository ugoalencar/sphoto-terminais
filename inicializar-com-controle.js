// inicializar-com-controle.js
// Consulta GitHub para verificar status do sistema antes de iniciar
// Executa ações de bloqueio/remoção se necessário

const fs = require('fs');
const path = require('path');
const { execSync, spawn } = require('child_process');

const BASE_PATH = __dirname;
const CONTROLE_LOCAL = path.join(BASE_PATH, 'controle-sistema.json');
const CONTROLE_CACHE = path.join(BASE_PATH, '.controle-cache.json');

console.log('[Inicialização] Sistema iniciando...');
console.log('[Inicialização] Consultando status via GitHub...\n');

async function inicializarComControle() {
    try {
        // 1. Fazer git pull para puxar última versão de controle-sistema.json
        console.log('[Git] Puxando atualizações do repositório...');
        try {
            execSync('git pull origin main', {
                cwd: BASE_PATH,
                stdio: 'pipe',
                timeout: 10000
            });
            console.log('[Git] ✓ Atualização concluída\n');
        } catch (err) {
            console.log('[Git] ⚠ Não foi possível atualizar (sem internet?). Usando cache local.\n');
            usarCacheLocal();
            return;
        }

        // 2. Ler arquivo de controle
        if (!fs.existsSync(CONTROLE_LOCAL)) {
            console.log('[AVISO] Arquivo controle-sistema.json não encontrado!');
            usarCacheLocal();
            return;
        }

        const controleSistema = JSON.parse(fs.readFileSync(CONTROLE_LOCAL, 'utf8'));

        console.log('╔════════════════════════════════════════╗');
        console.log('║      STATUS DO SISTEMA                 ║');
        console.log('╠════════════════════════════════════════╣');
        console.log(`║ Status: ${controleSistema.status.toUpperCase().padEnd(30)} ║`);
        console.log(`║ Atualizado: ${controleSistema.data_ultima_atualizacao.padEnd(25)} ║`);
        if (controleSistema.motivo_bloqueio) {
            console.log(`║ Motivo: ${controleSistema.motivo_bloqueio.padEnd(31)} ║`);
        }
        console.log('╚════════════════════════════════════════╝\n');

        // 3. Validar assinatura
        if (!validarAssinatura(controleSistema)) {
            console.error('[ERRO CRÍTICO] Arquivo de controle foi adulterado!');
            console.error('Bloqueando sistema por segurança.');
            executarScript('bloquear-sistema.bat');
            process.exit(1);
        }

        // 4. Executar ação conforme status
        switch (controleSistema.status.toLowerCase()) {
            case 'liberado':
                console.log('✓ Sistema LIBERADO. Iniciando aplicação...\n');
                salvarCacheLocal(controleSistema);
                return true; // Sinal para continuar inicialização

            case 'bloqueado':
                console.log('⏸ Sistema BLOQUEADO pelo administrador');
                if (controleSistema.motivo_bloqueio) {
                    console.log(`📌 Motivo: ${controleSistema.motivo_bloqueio}`);
                }
                console.log('\nExecutando procedimento de bloqueio...\n');
                salvarCacheLocal(controleSistema);
                await executarScript('bloquear-sistema.bat');
                process.exit(0);

            case 'removido':
                console.log('🗑 Sistema será REMOVIDO conforme solicitação');
                if (controleSistema.motivo_bloqueio) {
                    console.log(`📌 Motivo: ${controleSistema.motivo_bloqueio}`);
                }
                console.log('\nExecutando procedimento de remoção definitiva...\n');
                salvarCacheLocal(controleSistema);
                await executarScript('remover-definitivo.bat');
                process.exit(0);

            default:
                console.error('[ERRO] Status desconhecido:', controleSistema.status);
                process.exit(1);
        }

    } catch (err) {
        console.error('[ERRO durante inicialização]', err.message);
        console.log('\n[Fallback] Usando cache local...\n');
        usarCacheLocal();
        return true;
    }
}

function validarAssinatura(controle) {
    // Validação simples: verifica se tem chave_assinatura
    // Para máxima segurança, usar SSH/GPG signatures
    return controle.chave_assinatura &&
           typeof controle.chave_assinatura === 'string' &&
           controle.chave_assinatura.length > 0;
}

function salvarCacheLocal(controle) {
    try {
        fs.writeFileSync(
            CONTROLE_CACHE,
            JSON.stringify(controle, null, 2)
        );
    } catch (err) {
        console.warn('[Aviso] Não foi possível salvar cache local');
    }
}

function usarCacheLocal() {
    if (fs.existsSync(CONTROLE_CACHE)) {
        const cache = JSON.parse(fs.readFileSync(CONTROLE_CACHE, 'utf8'));
        console.log('[Cache] Usando status em cache:', cache.status);

        if (cache.status !== 'liberado') {
            console.log('[Segurança] Sistema estava bloqueado. Mantendo bloqueio.');
            executarScript('bloquear-sistema.bat');
            process.exit(0);
        }
    } else {
        console.log('[Cache] Nenhum cache encontrado. Prosseguindo com status padrão (liberado).');
    }
}

function executarScript(nomeScript) {
    return new Promise((resolve) => {
        const caminhoScript = path.join(BASE_PATH, nomeScript);

        if (!fs.existsSync(caminhoScript)) {
            console.error(`[ERRO] Script não encontrado: ${caminhoScript}`);
            resolve();
            return;
        }

        console.log(`[Executando] ${nomeScript}\n`);

        // Executar em background/detached
        const child = spawn('cmd.exe', ['/c', caminhoScript], {
            cwd: BASE_PATH,
            detached: true,
            stdio: 'inherit',
            windowsHide: false
        });

        child.on('close', (code) => {
            console.log(`[${nomeScript}] Finalizado com código: ${code}`);
            resolve();
        });

        child.on('error', (err) => {
            console.error(`[ERRO ao executar ${nomeScript}]`, err.message);
            resolve();
        });
    });
}

// Exportar função para uso
module.exports = {
    inicializarComControle,
    executarScript
};

// Se executado diretamente (não como módulo)
if (require.main === module) {
    inicializarComControle().then((podeIniciar) => {
        if (podeIniciar !== false) {
            console.log('[Sistema] Pronto para iniciar aplicação principal.');
            process.exit(0);
        }
    });
}
