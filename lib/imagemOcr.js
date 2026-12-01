// Recompressao de JPG puro (sem RAW par) pro padrao OCR + reducao pra 2000px.
//
// O preview leve do CR2 (ver lib/cr2Preview.js) nao e redimensionamento - e recorte de
// bytes de um JPEG que a camera ja grava menor dentro do RAW, mesma resolucao do JPG
// final. Um JPG puro nao carrega essa versao menor embutida; pra reduzir peso de
// verdade precisa decodificar e recomprimir - por isso o sharp aqui, unico lugar do
// projeto que usa uma lib de imagem de verdade.
//
// Todo JPG que vai pro OCR sai com no maximo 2000px no lado maior (6240x4160 -> 2000x1333):
// resolucao cheia e mais do que o OCR/Cadastro precisa. O lado RAW nunca e tocado.

const sharp = require('sharp');

const QUALIDADE_JPG_OCR = 75;
const LADO_MAXIMO_OCR = 2000;
// O preview do CR2 ja vem comprimido pela camera; ao reduzir, nao recomprime forte de novo.
const QUALIDADE_PREVIEW_REDUZIDO = 90;

// 'inside' = lado maior vira 2000, proporcao mantida (vale pra foto vertical tambem).
// withoutEnlargement: foto que ja e menor que 2000 nao e ampliada.
const OPCOES_REDUCAO = { width: LADO_MAXIMO_OCR, height: LADO_MAXIMO_OCR, fit: 'inside', withoutEnlargement: true };

// Recomprime um JPG puro: qualidade menor e reduzido pra 2000px no lado maior.
// Devolve ok:false em vez de lancar - quem chama decide o fallback (ex: manter o
// arquivo original), igual ao padrao de extrairPreview() em cr2Preview.js.
async function recomprimirParaOcr(caminhoOrigem, qualidade) {
    try {
        // .rotate() sem argumento le a tag EXIF de orientacao e ja assa a rotacao nos
        // pixels, normalizando a saida - sem isso o sharp NAO rotaciona nem preserva a
        // tag, e uma foto vertical sai deitada em qualquer visualizador. Parece um
        // no-op (nao muda o resultado "olhando" o arquivo), mas nao e: nao simplificar.
        // Tem que vir ANTES do resize, senao a foto vertical seria medida deitada.
        const buffer = await sharp(caminhoOrigem)
            .rotate()
            .resize(OPCOES_REDUCAO)
            .jpeg({ quality: qualidade || QUALIDADE_JPG_OCR })
            .toBuffer();
        return { ok: true, buffer };
    } catch (err) {
        return { ok: false, motivo: err.message };
    }
}

// Reduz o preview extraido do CR2 pra 2000px. Reduzir e melhoria, NAO condicao: se falhar,
// devolve o proprio preview (resolucao cheia, como era antes) - o OCR nunca deixa de sair.
async function reduzirPreviewParaOcr(bufferPreview) {
    try {
        return await sharp(bufferPreview)
            .rotate()
            .resize(OPCOES_REDUCAO)
            .jpeg({ quality: QUALIDADE_PREVIEW_REDUZIDO })
            .toBuffer();
    } catch (err) {
        console.error('OCR: nao reduziu o preview (segue em resolucao cheia):', err.message);
        return bufferPreview;
    }
}

module.exports = { recomprimirParaOcr, reduzirPreviewParaOcr, QUALIDADE_JPG_OCR, LADO_MAXIMO_OCR };
