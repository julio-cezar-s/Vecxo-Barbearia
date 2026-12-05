/* Foto de perfil dos profissionais (painel): preparo da imagem, envio e a tela do profissional com login próprio.
   O banco (Supabase) é simulado; o App é o de verdade (React + jsdom). As regras de permissão do banco
   são provadas em testes/banco (seção P). */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { carregarPacote } from "./ajuda-pacote.mjs";
import { LADO, LIMITE_BYTES, QUALIDADES, recorteQuadrado, reduzirFoto, validarArquivoFoto, MSG_ARQUIVO, MSG_GRANDE, MSG_LEITURA, MSG_PESADA } from "../../painel/src/utilitarios/foto.js";
import { montarLinhasEquipe } from "../../painel/src/utilitarios/equipe.js";
import { verificarProfissional } from "../../painel/src/utilitarios/permissao.js";

const aqui = dirname(fileURLToPath(import.meta.url));
let ok = 0, falhas = 0;
function chk(nome, condicao, detalhe) {
  if (condicao) { ok++; console.log("PASS | " + nome); }
  else { falhas++; console.log("FAIL | " + nome + (detalhe ? " -> " + String(detalhe).slice(0, 200) : "")); }
}

/* ---------- recorte e validação ---------- */
chk("recorte: paisagem pega o quadrado central", JSON.stringify(recorteQuadrado(800, 600)) === JSON.stringify({ sx: 100, sy: 0, lado: 600 }));
chk("recorte: retrato pega o quadrado central", JSON.stringify(recorteQuadrado(600, 1000)) === JSON.stringify({ sx: 0, sy: 200, lado: 600 }));
chk("recorte: já quadrada não corta", JSON.stringify(recorteQuadrado(500, 500)) === JSON.stringify({ sx: 0, sy: 0, lado: 500 }));
chk("validar: PDF e arquivo sem tipo são recusados", validarArquivoFoto({ type: "application/pdf", size: 10 }) === MSG_ARQUIVO && validarArquivoFoto({ type: "", size: 10 }) === MSG_ARQUIVO && validarArquivoFoto(null) === MSG_ARQUIVO);
chk("validar: imagem enorme (>25 MB) é recusada", validarArquivoFoto({ type: "image/jpeg", size: 26 * 1024 * 1024 }) === MSG_GRANDE);
chk("validar: foto comum passa", validarArquivoFoto({ type: "image/png", size: 3 * 1024 * 1024 }) === "");

/* ---------- reduzirFoto com navegador de mentira ---------- */
function ambiente({ largura = 4000, altura = 3000, tamanhos = [100000], falhaLeitura = false, semContexto = false } = {}) {
  const reg = { fechou: false, desenho: null, qualidades: [], tela: null };
  let n = 0;
  return {
    reg,
    createImageBitmap: async () => { if (falhaLeitura) throw new Error("formato"); return { width: largura, height: altura, close() { reg.fechou = true; } }; },
    document: { createElement: () => { const t = { width: 0, height: 0,
      getContext: () => (semContexto ? null : { set fillStyle(v) {}, fillRect() {}, drawImage: (...a) => { reg.desenho = a.slice(1); } }),
      toBlob: (cb, tipo, q) => { reg.qualidades.push(q); const tam = tamanhos[Math.min(n++, tamanhos.length - 1)]; cb(new Blob([new Uint8Array(tam)], { type: tipo })); } }; reg.tela = t; return t; } }
  };
}
const arq = { type: "image/jpeg", size: 5000000 };
{
  const a = ambiente();
  const b = await reduzirFoto(arq, a);
  chk("reduzir: devolve JPEG leve (≤ limite)", b.type === "image/jpeg" && b.size <= LIMITE_BYTES);
  chk("reduzir: quadrado de 512 px", a.reg.tela.width === LADO && a.reg.tela.height === LADO);
  chk("reduzir: recorta o centro da imagem original (4000x3000 -> 3000 de lado, x=500)", JSON.stringify(a.reg.desenho) === JSON.stringify([500, 0, 3000, 3000, 0, 0, LADO, LADO]), JSON.stringify(a.reg.desenho));
  chk("reduzir: libera a imagem da memória", a.reg.fechou === true);
  chk("reduzir: primeira tentativa na melhor qualidade", a.reg.qualidades[0] === QUALIDADES[0] && a.reg.qualidades.length === 1);
}
{
  const a = ambiente({ largura: 300, altura: 200 });
  await reduzirFoto(arq, a);
  chk("reduzir: imagem pequena não é ampliada (200 px)", a.reg.tela.width === 200);
}
{
  const a = ambiente({ tamanhos: [900000, 700000, 120000] });
  const b = await reduzirFoto(arq, a);
  chk("reduzir: se ficou pesada, baixa a qualidade até caber", a.reg.qualidades.length === 3 && b.size === 120000 && a.reg.qualidades[2] < a.reg.qualidades[0]);
}
{
  const a = ambiente({ tamanhos: [999999] });
  let erro = ""; try { await reduzirFoto(arq, a); } catch (e) { erro = e.message; }
  chk("reduzir: nunca consegue caber -> erro claro (e libera a imagem)", erro === MSG_PESADA && a.reg.fechou === true && a.reg.qualidades.length === QUALIDADES.length, erro);
}
for (const [nome, opc, esperado] of [["imagem ilegível", { falhaLeitura: true }, MSG_LEITURA], ["sem canvas 2D", { semContexto: true }, MSG_LEITURA]]) {
  let erro = ""; try { await reduzirFoto(arq, ambiente(opc)); } catch (e) { erro = e.message; }
  chk("reduzir: " + nome + " -> mensagem pronta", erro === esperado, erro);
}
{
  let erro = ""; try { await reduzirFoto({ type: "text/plain", size: 5 }, ambiente()); } catch (e) { erro = e.message; }
  chk("reduzir: arquivo que não é imagem nem tenta ler", erro === MSG_ARQUIVO);
}

/* ---------- equipe: salvar não regrava a foto ---------- */
{
  const linhas = montarLinhasEquipe([{ id: "a", nome: " Ana ", funcao: "", bio: "", especialidades: [], dias: "", foto_url: "https://velho/x.jpg", ativo: true }, { id: "b", nome: "Bia", especialidades: ["x"], ativo: false, _novo: true }]);
  chk("equipe: nenhuma linha leva foto_url (não desfaz troca feita com a tela aberta)", linhas.every((l) => !("foto_url" in l)));
  chk("equipe: demais campos continuam (nome aparado, padrões, ordem)", linhas[0].nome === "Ana" && linhas[0].funcao === "Barbeiro" && linhas[0].dias === "Seg a sáb" && linhas[1].ordem === 2 && linhas[1].ativo === false);
}

/* ---------- verificarProfissional ---------- */
{
  const bd = (r) => ({ from: () => { const c = { select: () => c, limit: () => Promise.resolve(r) }; return c; } });
  let r = await verificarProfissional(bd({ data: [{ id: "julio-cezar", nome: "Júlio", foto_url: null }], error: null }));
  chk("profissional: enxerga exatamente 1 barbeiro -> é profissional", r.barbeiro?.id === "julio-cezar" && r.erro === "");
  r = await verificarProfissional(bd({ data: [], error: null }));
  chk("profissional: não enxerga nenhum -> não é profissional (sem erro)", r.barbeiro === null && r.erro === "");
  r = await verificarProfissional(bd({ data: [{ id: "a" }, { id: "b" }], error: null }));
  chk("profissional: enxerga vários (não deveria) -> não é tratado como profissional", r.barbeiro === null);
  r = await verificarProfissional(bd({ data: null, error: { message: "Failed to fetch" } }));
  chk("profissional: erro de rede -> não sabe (com mensagem)", r.barbeiro === null && r.erro.length > 0);
  r = await verificarProfissional({ from: () => { throw new TypeError("network"); } });
  chk("profissional: exceção -> não sabe (com mensagem)", r.barbeiro === null && r.erro.length > 0);
}

/* ---------- App de verdade ---------- */
const { modulo, dom, esperar, clicar, botao, texto, act } = await carregarPacote(join(aqui, "permissao.entrada.jsx"));
const { createRoot, App, React } = modulo;
const sessao = { user: { id: "usuario-1", email: "julio@exemplo.com" } };

/* canvas e leitura de imagem de mentira no jsdom */
let tamanhoBlob = 80000;
dom.window.HTMLCanvasElement.prototype.getContext = () => ({ set fillStyle(v) {}, fillRect() {}, drawImage() {} });
dom.window.HTMLCanvasElement.prototype.toBlob = function (cb, tipo) { cb(new Blob([new Uint8Array(tamanhoBlob)], { type: tipo })); };
globalThis.createImageBitmap = async () => ({ width: 1200, height: 900, close() {} });

async function montar(sb) {
  globalThis.__sb = sb;
  document.body.innerHTML = '<div id="raiz"></div>';
  const raiz = createRoot(document.getElementById("raiz"));
  await act(async () => raiz.render(React.createElement(App)));
  for (let i = 0; i < 4; i++) await esperar();
  return raiz;
}
async function escolherArquivo(arquivo) {
  const entrada = document.querySelector('input[type="file"]');
  Object.defineProperty(entrada, "files", { value: [arquivo], configurable: true });
  await act(async () => { entrada.dispatchEvent(new dom.window.Event("change", { bubbles: true })); });
  for (let i = 0; i < 6; i++) await esperar();
}
const jpeg = () => new dom.window.File(["x"], "foto.jpg", { type: "image/jpeg" });
const ficha = { id: "julio-cezar", nome: "Júlio César", foto_url: null };
const naoAdmin = async () => ({ data: null, error: null });

{ /* profissional com login próprio */
  const chamadas = { upload: [], rpc: [] };
  const raiz = await montar({
    sessao, administradores: naoAdmin, barbeiros: async () => ({ data: [ficha], error: null }),
    upload: async (balde, caminho, arquivo, opcoes) => { chamadas.upload.push({ balde, caminho, tipo: arquivo.type, tam: arquivo.size, opcoes }); return { data: {}, error: null }; },
    rpc: async (nome, args) => { chamadas.rpc.push({ nome, args }); return { data: "https://x.supabase.co/storage/v1/object/public/fotos-profissionais/julio-cezar.jpg?v=1", error: null }; }
  });
  chk("profissional: vê a tela 'Minha foto' (não o painel nem 'Sem permissão')", texto().includes("Minha foto") && texto().includes("Júlio César") && !texto().includes("Sem permissão") && !document.querySelector(".adm-abas"), texto());
  chk("profissional: botão para escolher a foto e para sair", Boolean(botao("Escolher foto")) && Boolean(botao("Sair")));
  chk("profissional: sem foto ainda -> mostra a inicial", document.querySelector(".adm-foto-img span")?.textContent === "J" && !document.querySelector(".adm-foto-img img"));
  await escolherArquivo(jpeg());
  chk("envio: arquivo do próprio barbeiro, no balde certo, JPEG reduzido, substituindo o anterior",
    chamadas.upload.length === 1 && chamadas.upload[0].balde === "fotos-profissionais" && chamadas.upload[0].caminho === "julio-cezar.jpg"
    && chamadas.upload[0].tipo === "image/jpeg" && chamadas.upload[0].tam === 80000 && chamadas.upload[0].opcoes.upsert === true && chamadas.upload[0].opcoes.contentType === "image/jpeg", JSON.stringify(chamadas.upload));
  chk("envio: profissional chama definir_minha_foto SEM indicar barbeiro (o banco usa o do login)", chamadas.rpc.length === 1 && chamadas.rpc[0].nome === "definir_minha_foto" && Object.keys(chamadas.rpc[0].args).length === 0, JSON.stringify(chamadas.rpc));
  chk("envio: a foto nova aparece na tela e o botão vira 'Trocar foto'", document.querySelector(".adm-foto-img img")?.getAttribute("src")?.includes("julio-cezar.jpg?v=1") && Boolean(botao("Trocar foto")), document.querySelector(".adm-foto")?.innerHTML);
  chk("envio: avisa que deu certo", texto().includes("Foto atualizada."));
  await act(async () => raiz.unmount());
}
{ /* falha no envio do arquivo: nada de gravar endereço */
  const chamadas = { rpc: 0 };
  const raiz = await montar({ sessao, administradores: naoAdmin, barbeiros: async () => ({ data: [ficha], error: null }),
    upload: async () => ({ data: null, error: { message: "new row violates row-level security policy" } }),
    rpc: async () => { chamadas.rpc++; return { data: "x", error: null }; } });
  await escolherArquivo(jpeg());
  chk("falha no upload: mostra erro claro, NÃO grava endereço e continua na tela", chamadas.rpc === 0 && /Sem permissão para trocar/.test(document.querySelector(".adm-foto-erro")?.textContent || "") && texto().includes("Minha foto"), texto());
  chk("falha no upload: dá para tentar de novo (botão liberado)", !botao("Escolher foto").disabled);
  await act(async () => raiz.unmount());
}
{ /* upload ok, banco recusa gravar o endereço */
  const raiz = await montar({ sessao, administradores: naoAdmin, barbeiros: async () => ({ data: [ficha], error: null }),
    rpc: async () => ({ data: null, error: { message: "Envie a foto primeiro." } }) });
  await escolherArquivo(jpeg());
  chk("falha ao gravar o endereço: mostra o erro e não troca a foto exibida", /Envie a foto primeiro/.test(document.querySelector(".adm-foto-erro")?.textContent || "") && !document.querySelector(".adm-foto-img img"));
  await act(async () => raiz.unmount());
}
{ /* arquivo que não é imagem: nem chama o servidor */
  let chamou = 0;
  const raiz = await montar({ sessao, administradores: naoAdmin, barbeiros: async () => ({ data: [ficha], error: null }), upload: async () => { chamou++; return { error: null }; }, rpc: async () => { chamou++; return { data: "x", error: null }; } });
  await escolherArquivo(new dom.window.File(["x"], "doc.pdf", { type: "application/pdf" }));
  chk("PDF escolhido: erro na tela e nenhuma chamada ao servidor", chamou === 0 && /Escolha uma imagem/.test(document.querySelector(".adm-foto-erro")?.textContent || ""));
  await act(async () => raiz.unmount());
}
{ /* imagem que continua pesada demais: não envia */
  tamanhoBlob = LIMITE_BYTES + 1000;
  let chamou = 0;
  const raiz = await montar({ sessao, administradores: naoAdmin, barbeiros: async () => ({ data: [ficha], error: null }), upload: async () => { chamou++; return { error: null }; } });
  await escolherArquivo(jpeg());
  chk("foto que não encolhe o bastante: não envia e explica", chamou === 0 && /leve o bastante/.test(document.querySelector(".adm-foto-erro")?.textContent || ""));
  tamanhoBlob = 80000;
  await act(async () => raiz.unmount());
}
{ /* quem não é admin nem profissional */
  const raiz = await montar({ sessao, administradores: naoAdmin, barbeiros: async () => ({ data: [], error: null }) });
  chk("usuário comum (nem admin nem profissional): continua em 'Sem permissão'", texto().includes("Sem permissão") && !texto().includes("Minha foto"), texto());
  await act(async () => raiz.unmount());
}
{ /* administrador não cai na tela do profissional */
  const raiz = await montar({ sessao, administradores: async () => ({ data: { user_id: "usuario-1" }, error: null }), barbeiros: async () => ({ data: [ficha], error: null }) });
  chk("administrador: segue para o painel (não vê 'Minha foto')", !texto().includes("Minha foto") && !texto().includes("Sem permissão"), texto());
  await act(async () => raiz.unmount());
}
{ /* falha de rede ao descobrir se é profissional: não vira 'Sem permissão' */
  const raiz = await montar({ sessao, administradores: naoAdmin, barbeiros: async () => ({ data: null, error: { message: "Failed to fetch" } }) });
  chk("rede falha ao verificar profissional: pede para tentar de novo (não 'Sem permissão')", texto().includes("Não foi possível verificar") && !texto().includes("Sem permissão") && Boolean(botao("Tentar de novo")), texto());
  await act(async () => raiz.unmount());
}

console.log("\n" + ok + " passaram, " + falhas + " falharam");
process.exit(falhas ? 1 : 0);
