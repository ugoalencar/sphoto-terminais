# Registro de Desenvolvimento — SPhoto

Registro do que foi construído, **por que** foi construído assim, e o que ficou pendente.
Última atualização: **04/08/2026**.

O `git log` conta o *que* mudou. Este arquivo existe pra contar o *porquê* — as decisões que
custaram discussão e que, sem registro, seriam refeitas errado daqui a alguns meses.

---

## 1. Os três pacotes

| Pasta | Pra quem | Tem Redmine? | Diferença principal |
|---|---|---|---|
| `C:\sphoto` | Máquina interna (estúdio/QA) | Sim | O QA revisa o **JPG final exportado do Lightroom** (`Finalizadas\OS_x\<gtin>`) |
| `C:\sphoto-terminais` | Estações dos fotógrafos | Sim | O QA revisa o **JPG da captura** (`Finalizadas\OCR\OS_x\<gtin>`) |
| `C:\sphoto-externo` | Fotógrafo externo | **Não** | Só GTIN (sem OS). Tudo cai em `OS_NONE\<gtin>`, jpg e cr2 na mesma pasta |

Fora do sphoto:
- `C:\FotografoExterno` — entrega S3 do fotógrafo externo (jar próprio, credenciais embutidas)
- `C:\Apps\Syncimg` — robô que sobe pro bucket `WaitingConference` (**não é nosso**, já existia)
- `C:\SyncIMGSend` — robô que manda pro editor (**não é nosso**)

---

## 2. Estrutura de pastas (o mapa mental que resolve 90% das dúvidas)

```
Finalizadas\
├── OCR\OS_49800\7894726071245\      ← JPG da captura (preview da câmera)
│   ├── foto_0.jpg
│   ├── RT\foto_2.jpg
│   └── IS\foto_5.jpg
└── OS_49800\7894726071245\          ← RAW (.cr2) + JPG final do Lightroom
    ├── foto_0.CR2
    ├── RT\foto_2.CR2
    └── IS\foto_5.CR2
```

**As duas pastas são gêmeas**: mesmo GTIN, mesmas subpastas, **mesmo nome-base** — só muda a
extensão. Essa simetria é a chave de quase tudo abaixo.

- **Captura** (`index.html`) mostra o lado **OCR**.
- **QA do sphoto principal** lê `OS_x\<gtin>` (espera o Lightroom exportar o JPG final).
- **QA do terminais** lê `OCR\OS_x\<gtin>` (o JPG da captura, que existe assim que salva).
- **Entrega** (AgEnvio) sai **sempre** de `OS_x\<gtin>` — o arquivo de verdade, nunca o preview.

---

## 3. O que foi feito

### 3.1 Fazer rodar em outra máquina

| Problema | Causa real | Solução |
|---|---|---|
| Botões não chamavam os `.bat` | `index.html` aberto por duplo-clique (`file://`) → CORS bloqueia o fetch pra `localhost` | Script de redirect no topo do HTML pra `http://localhost:3000/index.html` |
| "node não reconhecido" | Node não instalado | Instalação |
| WebSocket nunca conectava via `localhost:3000` | Usava `window.location.host` (porta 3000) em vez da 8099 do `start.jar` | Fixado `ws://<host>:8099/events/` |
| Servidor caía | `uncaughtException` mantinha o processo zumbi | `process.exit(1)` + loop de reinício no `iniciar-server.bat` |
| Plataforma não ficava conectada | Limite de 8KB de header do Jetty, estourado por cookies acumulados do Chrome | Perfil de navegador dedicado (`.perfil-navegador`) |

### 3.2 QA em branco no terminal (offline)

**Causa:** o Vue e o Bootstrap vinham de CDN (internet). A máquina do estúdio tem internet e
funcionava; o terminal não tem → o Vue nunca carregava → a tela do QA renderizava **vazia**.

**Solução:** tudo local — `js/vue.global.js`, `css/bootstrap-icons.css`, `css/fonts/*`.
Zero `https://` nos HTMLs.

**Efeito colateral:** as fontes davam 404 porque o CSS as referencia com `?hash` na URL e o
`server.js` não removia a query antes de procurar o arquivo. Corrigido (+ MIME de `.woff/.woff2`).

### 3.3 O pareamento JPG ↔ CR2 (bug real, corrigido nos 3 pacotes)

**O bug:** mover pra subpasta e deletar agiam **só no JPG**. O `.cr2` ficava órfão — o JPG ia
pro `RT\`, o RAW ficava na raiz; apagava a foto e o RAW continuava lá ocupando disco.

**A correção:** parear por **nome-base**. Qualquer ação no JPG pega o RAW irmão junto, quando
existir. Pontos corrigidos:

- `server.js` → `DELETE /api/imagem`, `POST /api/marcar`, `POST /api/tag-subpasta`
- `lib/qaHub.js` → `moverParaSubpasta` (passou a casar por nome-base), `handleMarcarQa`

**Testado:** 12 cenários por pacote (36 no total, 0 falhas) + 5 testes nos endpoints reais
(mover, deletar, toggle, marcar no temp, deletar no temp). Extensão maiúscula (`.CR2`) funciona.

### 3.4 O QA do terminais (decisão de produto)

**Sintoma:** `/api/qa/tree` devolvia `{"os":[]}` no terminais, mesmo com fotos.

**Causa:** não era bug. O QA lia `OS_49800\<gtin>`, que tinha **só `.CR2`** — e o filtro esconde
GTIN sem JPG (*"Lightroom ainda não exportou, não há o que revisar"*). Os JPGs da captura estavam
na pasta `OCR\`, que o QA ignorava de propósito.

**Decisão:** no **terminais** (estação do fotógrafo), o QA passou a trabalhar no lado **OCR**
(JPG leve), e **todo comando espelha no `.CR2`** da pasta gêmea:

| Comando do QA (terminais) | Espelha no CR2 |
|---|---|
| Mover pra RT/IS/AP | Sim |
| Marcar `_coding` | Sim |
| Destino Mockup/Recorte | Sim |
| **Entrega (AgEnvio)** | **Lê do RAW** — nunca manda preview |

Implementado com `PASTA_QA_BASE` (= `Finalizadas\OCR`) e `pastaGtinRaw()` no
`sphoto-terminais/lib/qaHub.js`. **O sphoto principal não foi alterado** — lá o QA revisa o
JPG final do Lightroom, que é a função dele.

### 3.5 O preview embutido no CR2 (a descoberta que mudou o rumo)

Todo CR2 já carrega JPEGs prontos dentro dele. Medido nas fotos reais:

| | Resolução | Tamanho |
|---|---|---|
| JPG que a câmera grava | 6240x4160 | **20,3 MB** |
| Preview **embutido no CR2** | 6240x4160 | **1,7 MB** |
| Thumbnail embutido no CR2 | 160x120 | 9 KB |

**Mesma resolução, 12x mais leve, de graça.** Comparado em 1:1 na letra miúda do rótulo: o
preview embutido é **igual ou melhor** (menos granulado que o JPG da câmera).

Extrair **não é decodificar RAW** — é recorte de bytes, ~20 ms por foto, **zero dependência**
(nada de dcraw/libraw/ImageMagick pra instalar em cada máquina).

> **Armadilha do formato:** os dados do sensor também são gravados dentro do CR2 como
> *lossless JPEG* (27 MB) e aparecem numa varredura ingênua de marcadores — mas **não são foto**.
> Distinguem-se pelo SOF: `SOF0/1/2` + 3 componentes = foto; `SOF3` + 4 componentes = sensor.
> O `lib/cr2Preview.js` filtra por isso e pega o **maior preview visualizável**.

### 3.6 OCR pro Cadastro

**O contexto:** o JPG de OCR não é descarte — é **entregável** pro pessoal do cadastro, que usa
pra registrar o produto sem esperar a edição. Quando a demanda é pequena, o estúdio de RAW faz
esse trabalho também.

**O que foi construído:**

| Arquivo | O que faz |
|---|---|
| `lib/cr2Preview.js` | Extrai o JPEG embutido do CR2 |
| `lib/ocrCadastro.js` | Gera os JPG e copia pra pasta do Cadastro |
| `ocr-config.json` | Configuração (caminho, estrutura) — **editável sem tocar em código** |
| `server.js` | `POST /api/ocr/gerar` (aceita lista de arquivos ou o GTIN inteiro) |
| `index.html` + `css` | Checkbox **OCR** (no topo) e **`_ocr`** (por foto) |
| `js/app.js` | Ao Salvar/Finalizar com OCR ligado, gera e copia |

**As regras:**

| Situação | O que acontece |
|---|---|
| Checkbox OCR ligado, nenhuma foto marcada | Vai o **GTIN inteiro** (caso comum — OCR precisa de várias fotos) |
| Alguma foto marcada com `_ocr` | Vão **só as marcadas** |
| Foto em `RT` **e** marcada `_ocr` | Fica no RT no Finalizadas **e** vira JPG no Cadastro |

**Testado:** 8 fotos em ~1s, resolução cheia, 9,5 MB (os JPGs da câmera dariam ~160 MB).
GTIN sem RAW → 404 com mensagem clara. Foto dentro do RT + marcada `_ocr` → só ela, nome limpo.

---

## 4. Decisões e o porquê (não refazer sem ler)

### 4.1 O `_ocr` é sufixo, não subpasta

`RT/IS/AP` são **mutuamente exclusivas** — o arquivo só fica em uma por vez. Se o OCR fosse uma
delas, marcar OCR **tiraria a foto do RT**. E a mesma foto pode ser de edição **e** de OCR.

Como sufixo (igual ao `_coding`), as duas coisas convivem. E não há conflito estrutural porque
**a regra de subpasta vale só no Finalizadas** — no Cadastro vai tudo solto.

### 4.2 O sphoto NÃO escreve o status do OCR no Redmine

Quem muda `Foto (OCR)` de *Aguardando Início* → *Concluído* é o **robô do Cadastro**, que roda
em outra máquina e já funciona.

**Por quê:** o status tem que dizer a verdade. "Concluído" significa *o cadastro tem o arquivo* —
só o robô sabe disso, porque ele marca **depois** de subir. Se o sphoto marcasse na hora de
**copiar**, bastaria o robô estar parado ou a rede cair pro Redmine mentir: diz entregue, e o
cadastro não recebeu nada.

**Precedente:** essa decisão já era do projeto, está escrita no `qaHub.js`:
> *"o robô mesmo muda pra 'Ag. Conferência' depois do upload. **Por isso o QA Hub só grava os
> campos extras DEPOIS que o robô já rodou — não mexemos na Situação das Imagens nessa etapa.**"*

**Quem entrega é dono do status.** Dois donos do mesmo campo = corrida.

### 4.3 Falha no OCR não derruba o Salvar

As fotos já estão salvas; aparece um aviso *"OCR não foi gerado: … (as fotos foram salvas)"*.
Como o preview mora dentro do CR2, dá pra refazer depois. **Nunca se perde o trabalho do
fotógrafo por causa da rede.**

### 4.4 Redmine: OCR e fotografia são campos independentes

| Campo | Valores |
|---|---|
| `cf_15` — Situação das Imagens | Aguardando Fotografia (18), Aguardando QA Fotografia (19), Aguardando Edição (20), Ag. Conferência (154)… |
| `cf_16` — **Foto (OCR)** | Aguardando Início (26), Em andamento (27), **Concluído (28)**, Não aplicável (130) |

São **trilhos paralelos** — um GTIN pode estar "Aguardando Início" no OCR **e** "Aguardando
Fotografia" ao mesmo tempo. Um não bloqueia o outro. Tratar um campo como se servisse aos dois
fluxos é a origem da sensação de "ter que trocar o conector".

Observação: os **8 conectores** existentes condicionam **só** em "Situação das Imagens".
**Nenhum toca em "Foto (OCR)"**. O motor de regras é genérico (condiciona em qualquer
`REDMINE_CUSTOM_FIELD` pelo nome), então um conector de OCR é possível — mas hoje não existe.

---

## 5. O fluxo do "enviar para conferência" (investigado, funciona)

```
1. sphoto copia   Finalizadas\OS_x\<gtin>  →  C:\Apps\Syncimg\Fotografados\AgEnvio\OS_x\<gtin>
2. sphoto abre o terminal e roda o syncIMG.jar
3. robô sobe cada arquivo  →  bucket WaitingConference
4. robô MOVE o que subiu   →  Fotografados\Enviadas\OS_x\<gtin>
```

O AgEnvio é **fila**: o que sobe sai de lá. `Enviadas` cheio + `AgEnvio` vazio = deu certo.

**"Enviar OS"** = o mesmo, na OS toda (dispara o robô uma vez no final), com dois filtros que
**pulam GTINs em silêncio**:
- já marcado como enviado (`sphoto-qa-enviado.json`)
- sem nenhum JPG na raiz

> **Nota:** `WaitingConference` é o bucket daqui (`C:\Apps\Syncimg\ini.conf`).
> `work-in-progress-post-production` é do `D:\synd_externo` — robô do **fotógrafo externo**,
> outra coisa.

---

## 6. Armadilhas conhecidas

1. **Deixe o terminal do robô aberto até terminar.** Em 15/07 um envio parou no meio (3 de 8
   arquivos) porque o processo morreu. O bat termina com `pause` — quando aparecer *"Pressione
   qualquer tecla"*, aí sim pode fechar.
   **Risco associado:** se o robô parar **depois** de já ter mudado o status pra "Ag. Conferência",
   ao rodar de novo ele **ignora** o GTIN (a condição da regra não bate mais) e os arquivos que
   faltam ficam órfãos — Redmine dizendo "entregue", metade das fotos nunca enviada.

2. **`ocr-config.json` → `pastaCadastro` é um palpite.** O `\\192.168.2.201` não estava acessível
   quando foi configurado. **Confira antes de usar em produção.**

3. **Uma porta 3000 só.** Se o sphoto principal e o terminais rodarem na mesma máquina, um dos
   dois não sobe (`EADDRINUSE`) e a interface do outro conversa com o servidor errado — sintoma
   confuso, dados de outra pasta aparecendo.

4. **O OCR gera o GTIN inteiro, não só o palco.** Salvar em duas tacadas com o checkbox ligado só
   na segunda faz a primeira ir junto. É idempotente (sobrescreve), mas não é "só o palco".

5. **Cache do navegador.** Depois de atualizar arquivos, **Ctrl+Shift+R** — senão o HTML velho
   continua rodando e parece que a correção não funcionou.

---

## 7. Pendências

- [ ] **Confirmar o caminho do Cadastro** no `ocr-config.json` (o único bloqueio real do OCR).
- [ ] Botão **"Gerar OCR do GTIN"** retroativo — pra quando esquecerem de marcar. O endpoint já
      aceita lista de arquivos; falta só o botão.
- [ ] Avisos de silêncio no QA:
      - *"enviei 7 de 10 GTINs — 3 pulados (sem JPG)"*
      - *"GTIN xxx: 5 arquivos ainda no AgEnvio, não subiram"*
      - `Foto (OCR)` do Redmine em modo leitura (avisa quando o robô vai ignorar o GTIN)
- [ ] **Miniaturas no QA.** Hoje a tela embute a imagem inteira em base64 — um GTIN de 6 fotos
      carrega ~105 MB. Usar o thumbnail de 9 KB (embutido no CR2) na grade e a imagem cheia só
      ao ampliar deixaria instantâneo.
- [ ] **Decisão em aberto:** desligar o JPG da câmera e ir de RAW-only (o preview embutido cobre
      visualização **e** OCR). Elimina 20 MB por foto **e** a classe inteira de bug de pareamento —
      um arquivo só não tem como dessincronizar. Fazer **em etapas**, com fallback, e só depois do
      cadastro aprovar o OCR gerado.

---

## 8. Detalhe que ficou pendente de conferir

A câmera do terminal está gravando JPG em **resolução cheia, 20,3 MB** (6240x4160) — não é a
configuração de "JPG de baixa resolução só pra visualização" que se esperava. São 20 MB por foto
gravados e depois descartados. **Vale conferir a configuração da câmera**, independente de
qualquer decisão sobre RAW-only.

---

## 9. JPG órfão (sem RAW) — tratamento unificado (04/08/2026)

### 9.1 Problema original

Antes de 04/08/2026, o sistema tratava **JPG sem CR2 par** (câmera sem RAW habilitado) de forma
**diferente do CR2**, causando vários problemas:

| Problema | Comportamento antigo | Impacto |
|----------|---------------------|---------|
| JPG ia só pra OCR | `salvarImagens()` enviava JPG só para `Finalizadas\OCR\OS_x\gtin\` | JPG sumia do palco Anterior e do QA Hub |
| Não aparecia no QA | QA lê `Finalizadas\OS_x\gtin\` (lado RAW) | GTIN com só JPG = invisível |
| Comandos não funcionavam | Subpastas, sufixos, etc. não achavam o arquivo | Fluxo quebrado para câmera sem RAW |
| OCR não era gerado | Não havia versão reduzida | Pasta OCR ficava vazia |
| Arquivos sem padrão em OS_NONE | `escanearOsNone()` movia sem renomear | Nomes arbitrários após encontrar OS |

**Resumo:** JPG órfão era cidadão de segunda classe — não tinha o mesmo tratamento do CR2.

### 9.2 Solução implementada

**Decisão de design:** JPG órfão = CR2 em **todas** as funções do sistema.

#### Commits realizados (04/08/2026):

| Commit | O que faz | Arquivos |
|--------|-----------|----------|
| `971760d` | Renomeia arquivos e gera OCR ao mover de OS_NONE → OS_x | `server.js`, `js/app.js` |
| `ba7c8d3` | JPG órfão vai para lado RAW (igual CR2) | `server.js` |
| `1ec44aa` | JPG órfão gera OCR automaticamente ao salvar | `server.js` |
| `36919ee` | Preserva qualidade original em Finalizadas (só OCR reduz) | `server.js` |

#### 9.2.1 Fluxo ao salvar JPG órfão (`salvarImagens()`)

**Antes:**
```javascript
if (ehJpg) {
    destino = path.join(pastaDestinoJpg, ...); // Só OCR
}
```

**Agora:**
```javascript
if (ehJpg && pastaRawGtin) {
    // 1. COPIA JPG original (temp) → Finalizadas\OS_x\gtin\ (qualidade máxima)
    fs.copyFileSync(origem, destinoRaw);
    
    // 2. RECOMPRIME para OCR → OCR\OS_x\gtin\ (qualidade 75)
    const recompressao = await imagemOcr.recomprimirParaOcr(destinoRaw, cfgOcr.qualidadeJpgOcr);
    fs.writeFileSync(destinoOcr, recompressao.buffer);
    
    // 3. APAGA da temp
    fs.unlinkSync(origem);
}
```

**Resultado:**
- `Finalizadas\OS_x\gtin\foto.jpg` → Original (~2-5 MB, qualidade máxima)
- `OCR\OS_x\gtin\foto.jpg` → Reduzido (~200-500 KB, qualidade 75)

#### 9.2.2 Fluxo ao encontrar OS (`escanearOsNone()`)

**Antes:**
```javascript
// Movia sem renomear
moverPastaGtin(pastaOcrNone, destinoOcr);
moverPastaGtin(pastaRawNone, destinoRaw);
// Sem geração de OCR
```

**Agora:**
```javascript
// PASSO 1: Renomeia para GTIN_dd_MM_yyyy_HH_mm_ss_indice.ext
renomearArquivosGtin(pastaOcrNone, gtin);
renomearArquivosGtin(pastaRawNone, gtin);

// PASSO 2: Move para OS_x
moverPastaGtin(pastaOcrNone, destinoOcr);
moverPastaGtin(pastaRawNone, destinoRaw);

// PASSO 3: Gera OCR automaticamente (detecta JPG órfão)
const resultadoOcr = await ocrCadastro.gerarOcr(os, gtin, []);
// Copia para Cadastro automaticamente (se configurado)
```

**Feedback visual melhorado:**
```
7896050202081 → OS_50086 (5 renomeados, 5 movidos, 5 OCR gerados, 5 → Cadastro)
```

#### 9.2.3 Geração de OCR (`lib/ocrCadastro.js`)

**Já estava preparado** para detectar JPG órfão:

```javascript
// Lista fontes de OCR: RAW + JPG órfão (sem RAW de mesmo nome-base)
function listarFontesOcr(os, gtin) {
    const basesRaw = new Set(nomes.filter(ehRaw).map(n => nomeBase(n).toLowerCase()));
    
    nomes.forEach(nome => {
        if (ehRaw(nome)) {
            achados.push({ caminho, nome, subpasta, tipo: 'raw' });
        } else if (/\.jpe?g$/i.test(nome) && !basesRaw.has(nomeBase(nome).toLowerCase())) {
            achados.push({ caminho, nome, subpasta, tipo: 'jpg' }); // JPG órfão
        }
    });
}

// Gera OCR: RAW = extrai preview | JPG = recomprime
const resultado = fonte.tipo === 'raw'
    ? extrairPreview(fonte.caminho)
    : await recomprimirParaOcr(fonte.caminho, cfg.qualidadeJpgOcr);
```

### 9.3 Comparação de comportamento

| Função | CR2 (já funcionava) | JPG órfão (antes) | JPG órfão (agora) |
|--------|---------------------|-------------------|-------------------|
| **Salvar** | → `OS_x\gtin\` | → `OCR\OS_x\gtin\` ❌ | → `OS_x\gtin\` ✅ |
| **Gerar OCR** | Extrai preview embutido | Não gerava ❌ | Recomprime (Q75) ✅ |
| **Estrutura OCR** | Preview já existe | Vazia ❌ | Criada automaticamente ✅ |
| **Aparecer Anterior** | ✅ Sim | ❌ Não | ✅ Sim |
| **QA Hub** | ✅ Lista | ❌ Invisível | ✅ Lista |
| **Comandos** | ✅ Todos | ❌ Não funciona | ✅ Todos |
| **Encontrar OS** | Renomeia + move | Não renomeava ❌ | Renomeia + move + OCR ✅ |
| **Cadastro** | ✅ Copia OCR | ❌ Não gerava | ✅ Copia OCR ✅ |

### 9.4 Por que é importante

**Caso de uso real:** Terminal configurado com **câmera só JPG** (sem RAW):
- Antes: fotos sumiam do sistema, não apareciam no QA, comandos não funcionavam
- Agora: funciona **idêntico** ao modo RAW (CR2)

**Compatibilidade:** Sistema agora suporta **3 modos de câmera**:
1. **JPG + RAW** (modo completo) — RAW em `OS_x`, JPG descartado na captura
2. **RAW-only** (recomendado) — preview embutido serve pra tudo
3. **JPG-only** (agora funciona!) — JPG órfão tratado igual ao CR2

### 9.5 Testado e validado

**GTIN 7896050202081** (04/08/2026):
```
Finalizadas\OS_50086\7896050202081\
├── 7896050202081_03_08_2026_17_13_00_0.jpg  (1.2 MB) ← Original
├── 7896050202081_03_08_2026_17_13_00_7.jpg  (4.7 MB) ← Original
└── 7896050202081_03_08_2026_17_13_00_9.jpg  (7.5 MB) ← Original

OCR\OS_50086\7896050202081\
├── 7896050202081_03_08_2026_17_13_00_0.jpg  (125 KB) ← Reduzido (~90%)
├── 7896050202081_03_08_2026_17_13_00_7.jpg  (358 KB) ← Reduzido (~92%)
└── 7896050202081_03_08_2026_17_13_00_9.jpg  (555 KB) ← Reduzido (~93%)
```

**Redução média de tamanho:** 90-93% (igual ao preview embutido do CR2).

### 9.6 O que NÃO mudou

- **Modo OCR** (checkbox do topo): continua funcionando igual (descarta o RAW após extrair preview)
- **Estrutura de pastas gêmeas**: mantida (RAW + OCR espelhadas)
- **QA Hub**: continuou lendo o lado RAW (`OS_x\gtin\`)
- **Entrega**: continua saindo do lado RAW (nunca do OCR)
- **CR2**: comportamento inalterado

### 9.7 Armadilhas evitadas

1. **Não usar `renameSync` antes de recomprimir:** Se movesse primeiro, o JPG original seria
   "consumido" e ambos os lados ficariam com qualidade reduzida. A ordem correta é:
   `COPIAR → RECOMPRIMIR → APAGAR`.

2. **Não recomprimir o arquivo da temp:** Se recomprimisse o arquivo ainda na temp, o original
   seria perdido antes de chegar no lado RAW. A recompressão acontece **depois** de copiar o
   original pro destino final.

3. **Não confundir "modo OCR" com "JPG órfão":** São coisas diferentes:
   - **Modo OCR** = checkbox ligado, descarta RAW após gerar JPG leve
   - **JPG órfão** = câmera sem RAW, JPG é o arquivo principal

