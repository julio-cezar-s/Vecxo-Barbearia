// Regras puras (sem rede, sem banco) da função "gerenciar-profissional": validação do pedido.
// Ficam num arquivo à parte para os testes do repositório rodarem em Node (testes/painel/gerenciar.teste.mjs).

export const ACOES = ["criar", "trocar_senha", "remover"];
export const SENHA_MIN = 8;
export const SENHA_MAX = 72; // limite do bcrypt: acima disso o final da senha seria ignorado em silêncio

const RE_EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/;
const RE_BARBEIRO = /^[a-z0-9-]{1,60}$/;

/* Devolve { erro } com texto pronto para o painel, ou { acao, barbeiroId, email?, senha? } já limpos. */
export function validarPedido(corpo) {
  if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) return { erro: "Pedido inválido." };
  const acao = corpo.acao;
  if (!ACOES.includes(acao)) return { erro: "Pedido inválido." };
  const barbeiroId = typeof corpo.barbeiro_id === "string" ? corpo.barbeiro_id.trim() : "";
  if (!RE_BARBEIRO.test(barbeiroId)) return { erro: "Profissional inválido." };
  const saida = { acao, barbeiroId };

  if (acao === "criar") {
    const email = typeof corpo.email === "string" ? corpo.email.trim().toLowerCase() : "";
    if (email.length > 254 || !RE_EMAIL.test(email)) return { erro: "Informe um e-mail válido." };
    saida.email = email;
  }
  if (acao === "criar" || acao === "trocar_senha") {
    const senha = typeof corpo.senha === "string" ? corpo.senha : "";
    if (senha.length < SENHA_MIN) return { erro: `A senha precisa ter pelo menos ${SENHA_MIN} caracteres.` };
    if (senha.length > SENHA_MAX) return { erro: `A senha pode ter no máximo ${SENHA_MAX} caracteres.` };
    if (saida.email && senha.toLowerCase() === saida.email) return { erro: "A senha não pode ser igual ao e-mail." };
    saida.senha = senha;
  }
  return saida;
}
