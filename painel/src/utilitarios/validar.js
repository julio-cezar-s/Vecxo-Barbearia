/* Regras de validação de cada página. Cada função devolve uma lista de mensagens. */
import { DIAS } from "./formatar.js";

export function validarNegocio({ config, contatos }) {
  const erros = [];
  let temWhatsapp = false;
  let temPrincipal = false;

  contatos.forEach((c, i) => {
    const nome = (c.rotulo || "").trim() || `Número ${i + 1}`;
    const d = String(c.numero || "").replace(/\D/g, "");
    if (c.tipo === "whatsapp") {
      temWhatsapp = true;
      if (c.principal) temPrincipal = true;
      if (!/^55\d{10,11}$/.test(d)) erros.push(`${nome}: o WhatsApp precisa de 55 + DDD + número. Só dígitos.`);
    } else if (!/^(55)?\d{10,11}$/.test(d)) {
      erros.push(`${nome}: o telefone precisa de DDD + número (10 ou 11 dígitos).`);
    }
    if (!(c.rotulo || "").trim()) erros.push(`${nome}: informe o nome do contato.`);
  });
  if (!temWhatsapp) erros.push("Contatos: cadastre pelo menos um WhatsApp para receber os agendamentos.");
  else if (!temPrincipal) erros.push('Contatos: marque qual WhatsApp é o "principal". É para ele que vão os agendamentos.');

  if (config.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(config.email)) erros.push("E-mail: confira o endereço digitado.");
  if (!config.endereco.trim()) erros.push("Endereço: preencha para o mapa funcionar.");
  return erros;
}

export function validarHorarios(horarios) {
  const erros = [];
  let abertos = 0;
  for (let d = 0; d <= 6; d++) {
    const h = horarios[d];
    if (!h) continue;
    abertos++;
    if (!(Number(h[1]) > Number(h[0]))) erros.push(`${DIAS[d]}: o horário de fechar precisa ser depois do de abrir.`);
  }
  if (!abertos) erros.push("Horários: deixe pelo menos um dia aberto.");
  return erros;
}

const numero = (v) => Number(String(v).replace(",", "."));

export function validarServicos(servicos) {
  const erros = [];
  if (!servicos.some((s) => s.ativo)) erros.push("Serviços: deixe pelo menos um serviço ativo.");
  servicos.forEach((s, i) => {
    const nome = s.nome.trim() || `Serviço ${i + 1}`;
    if (!s.nome.trim()) erros.push(`${nome}: falta o nome.`);
    if (s.preco === "" || !(numero(s.preco) >= 0)) erros.push(`${nome}: informe um preço válido.`);
    if (!(numero(s.duracao_min) > 0) || !Number.isInteger(numero(s.duracao_min))) erros.push(`${nome}: informe a duração em minutos (número inteiro).`);
  });
  return erros;
}

export function validarEquipe(barbeiros) {
  const erros = [];
  if (!barbeiros.some((b) => b.ativo)) erros.push("Equipe: deixe pelo menos um profissional ativo.");
  barbeiros.forEach((b, i) => {
    if (!b.nome.trim()) erros.push(`Profissional ${i + 1}: falta o nome.`);
  });
  return erros;
}

export function validarVagas(vagas) {
  const erros = [];
  vagas.forEach((v, i) => {
    const nome = v.titulo.trim() || `Vaga ${i + 1}`;
    if (v.titulo.trim().length < 2) erros.push(`${nome}: falta o título (ex.: Barbeiro).`);
    if (v.titulo.trim().length > 80) erros.push(`${nome}: o título passa de 80 letras.`);
    if (v.modelo === "outro" && (v.modelo_texto || "").trim().length < 2) erros.push(`${nome}: escreva o nome da forma de contratação (ex.: Parceria).`);
    if ((v.modelo_texto || "").length > 60) erros.push(`${nome}: o nome da forma de contratação passa de 60 letras.`);
    if ((v.descricao || "").length > 600) erros.push(`${nome}: a descrição passa de 600 letras.`);
    if ((v.requisitos || "").length > 400) erros.push(`${nome}: os requisitos passam de 400 letras.`);
  });
  return erros;
}

export { numero };
