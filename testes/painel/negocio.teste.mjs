/* Testa a montagem do que o painel envia ao banco ao salvar "Dados do negócio" (painel/src/utilitarios/negocio.js). */
import { montarPayloadNegocio } from "../../painel/src/utilitarios/negocio.js";

let ok = 0, falhas = 0;
function chk(nome, condicao, detalhe) {
  if (condicao) { ok++; console.log("PASS | " + nome); }
  else { falhas++; console.log("FAIL | " + nome + (detalhe ? " -> " + detalhe : "")); }
}

const config = { email: "  a@b.com ", instagram: " @x ", endereco: " Rua 1 ", referencia: " ", fuso_horario: "America/Manaus" };
const contatos = [
  { id: "id-1", rotulo: " Recepção ", tipo: "whatsapp", numero: "+55 (69) 99273-6701", exibicao: "", principal: true },
  { id: "id-2", rotulo: "Fixo", tipo: "telefone", numero: "(69) 3441-0000", exibicao: " Fixo da loja ", principal: true },
  { id: "id-3", rotulo: "Outro", tipo: "whatsapp", numero: "69988887777", exibicao: undefined, principal: false }
];
const { p_config, p_contatos } = montarPayloadNegocio({ config, contatos });

chk("dados gerais aparados", p_config.email === "a@b.com" && p_config.instagram === "@x" && p_config.endereco === "Rua 1" && p_config.referencia === "");
chk("fuso horário segue como está", p_config.fuso_horario === "America/Manaus");
chk("número vira só dígitos", p_contatos[0].numero === "5569992736701" && p_contatos[1].numero === "6934410000");
chk("'como aparece' vazio é formatado sozinho", p_contatos[0].exibicao === "(69) 99273-6701" && p_contatos[2].exibicao === "(69) 98888-7777", p_contatos.map((c) => c.exibicao).join("|"));
chk("'como aparece' digitado é mantido (aparado)", p_contatos[1].exibicao === "Fixo da loja");
chk("telefone fixo nunca é principal, mesmo marcado", p_contatos[1].principal === false && p_contatos[0].principal === true);
chk("ordem segue a posição (1, 2, 3)", p_contatos.map((c) => c.ordem).join() === "1,2,3");
chk("o id de cada contato vai junto (o banco remove o que não estiver na lista)", p_contatos.map((c) => c.id).join() === "id-1,id-2,id-3");
chk("rótulo aparado", p_contatos[0].rotulo === "Recepção");
chk("sem contatos: lista vazia (e não erro)", montarPayloadNegocio({ config, contatos: [] }).p_contatos.length === 0);

console.log("\n" + ok + " passaram, " + falhas + " falharam");
process.exit(falhas ? 1 : 0);
