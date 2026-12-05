/* Prepara a foto do profissional no próprio aparelho antes de enviar:
   recorta um quadrado do centro, reduz para 512 px e comprime em JPEG até caber em 250 KB.
   Assim o envio é rápido e o arquivo no Supabase Storage fica pequeno (o bucket aceita até 300 KB). */

export const LADO = 512;
export const LIMITE_BYTES = 250 * 1024;
export const QUALIDADES = [0.85, 0.75, 0.65, 0.55, 0.45, 0.35];
const ORIGINAL_MAX = 25 * 1024 * 1024;

export const MSG_ARQUIVO = "Escolha uma imagem (foto JPG, PNG ou WebP).";
export const MSG_GRANDE = "Essa imagem é grande demais. Escolha uma de até 25 MB.";
export const MSG_LEITURA = "Não foi possível ler essa imagem. Tente outra foto (JPG ou PNG).";
export const MSG_PESADA = "Não foi possível deixar a foto leve o bastante. Tente outra imagem.";

/* Quadrado central de uma imagem largura x altura. */
export function recorteQuadrado(largura, altura) {
  const lado = Math.min(largura, altura);
  return { sx: Math.round((largura - lado) / 2), sy: Math.round((altura - lado) / 2), lado };
}

/* Texto de erro (ou "" se o arquivo serve) antes mesmo de tentar ler a imagem. */
export function validarArquivoFoto(arquivo) {
  if (!arquivo || !/^image\//i.test(arquivo.type || "")) return MSG_ARQUIVO;
  if (arquivo.size > ORIGINAL_MAX) return MSG_GRANDE;
  return "";
}

/* Devolve um Blob JPEG quadrado. Lança Error com mensagem pronta para mostrar. */
export async function reduzirFoto(arquivo, ambiente = globalThis) {
  const aviso = validarArquivoFoto(arquivo);
  if (aviso) throw new Error(aviso);
  let imagem;
  try { imagem = await ambiente.createImageBitmap(arquivo); } catch { throw new Error(MSG_LEITURA); }
  try {
    const { sx, sy, lado } = recorteQuadrado(imagem.width, imagem.height);
    if (!lado) throw new Error(MSG_LEITURA);
    const tela = ambiente.document.createElement("canvas");
    const saida = Math.min(LADO, lado);
    tela.width = saida; tela.height = saida;
    const contexto = tela.getContext("2d");
    if (!contexto) throw new Error(MSG_LEITURA);
    contexto.fillStyle = "#fff"; /* PNG com fundo transparente vira branco, não preto */
    contexto.fillRect(0, 0, saida, saida);
    contexto.drawImage(imagem, sx, sy, lado, lado, 0, 0, saida, saida);
    for (const q of QUALIDADES) {
      const blob = await new Promise((r) => tela.toBlob(r, "image/jpeg", q));
      if (blob && blob.type === "image/jpeg" && blob.size <= LIMITE_BYTES) return blob;
    }
    throw new Error(MSG_PESADA);
  } finally {
    if (typeof imagem.close === "function") imagem.close();
  }
}
