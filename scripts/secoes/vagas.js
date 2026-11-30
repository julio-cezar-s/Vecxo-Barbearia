/* Seção "Trabalhe conosco": mostra só as vagas anunciadas pelo painel. Sem vaga anunciada, a seção e os links ficam escondidos. */
(function (N) {
  "use strict";
  var u = N.util, $ = u.$;

  var NOMES = { cadeira: "Aluguel de cadeira", comissao: "Comissão", fixo: "Salário fixo" };
  var EXPLICACOES = {
    cadeira: "Você paga uma mensalidade pela cadeira e trabalha nela atendendo os clientes. Valor da mensalidade a combinar.",
    comissao: "Você recebe uma porcentagem sobre cada atendimento realizado. Percentual a combinar.",
    fixo: "Salário mensal fixo. Valor a combinar."
  };

  var vagas = (N.vagas || []).filter(function (v) { return v && v.titulo && v.ativo !== false; });
  if (!vagas.length) return;

  var principal = u.whatsappPrincipal();
  var caixa = $("listaVagas");

  vagas.forEach(function (v) {
    var nomeModelo = v.modelo === "outro" ? v.modeloTexto : NOMES[v.modelo];
    if (!nomeModelo) return;

    var cartao = u.criar("article", "vaga");
    cartao.appendChild(u.criar("p", "role", nomeModelo));
    cartao.appendChild(u.criar("h3", null, v.titulo));
    if (EXPLICACOES[v.modelo]) cartao.appendChild(u.criar("p", null, EXPLICACOES[v.modelo]));
    if (v.descricao) cartao.appendChild(u.criar("p", null, v.descricao));
    if (v.requisitos) {
      var procura = u.criar("p", "vaga-procura");
      procura.appendChild(u.criar("strong", null, "O que procuramos: "));
      procura.appendChild(document.createTextNode(v.requisitos));
      cartao.appendChild(procura);
    }

    if (principal) {
      var mensagem = "Olá! Vi a vaga de " + v.titulo + " (" + nomeModelo + ") no site da Vecxo Barbearia e tenho interesse. Pode me passar mais informações?";
      var botao = u.criar("a", "btn primary", "Quero me candidatar");
      botao.href = "https://wa.me/" + principal.numero + "?text=" + encodeURIComponent(mensagem);
      botao.target = "_blank";
      botao.rel = "noopener";
      cartao.appendChild(botao);
    } else {
      var contato = u.criar("a", "btn", "Ver contatos");
      contato.href = "#contato";
      cartao.appendChild(contato);
    }
    caixa.appendChild(cartao);
  });

  if (!caixa.children.length) return;
  $("vagas").hidden = false;
  $("navVagas").hidden = false;
  $("rodapeVagas").hidden = false;
  $("fichaVagas").hidden = false;
})(window.Navalha);
