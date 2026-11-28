/* Funções de apoio usadas pelos outros scripts. */
(function (N) {
  "use strict";

  function $(id) { return document.getElementById(id); }

  var moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

  function zero(n) { return (n < 10 ? "0" : "") + n; }

  function horaCheia(h) { return h + "h"; }

  /* Cria um elemento com classe e texto. */
  function criar(tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto != null) e.textContent = texto;
    return e;
  }

  function servicoPorId(id) {
    return N.servicos.filter(function (s) { return s.id === id; })[0];
  }

  function barbeiroPorId(id) {
    return N.barbeiros.filter(function (b) { return b.id === id; })[0];
  }

  var temporizadorAviso;
  function aviso(mensagem) {
    var antigo = document.querySelector(".toast");
    if (antigo) antigo.remove();
    var t = criar("div", "toast", mensagem);
    t.setAttribute("role", "status");
    document.body.appendChild(t);
    clearTimeout(temporizadorAviso);
    temporizadorAviso = setTimeout(function () { t.remove(); }, 2200);
  }

  /* WhatsApp que recebe os agendamentos: só o marcado como principal e com número válido
     (55 + DDD + número). Se não houver, devolve null e o site não monta nenhum link. */
  function whatsappPrincipal() {
    var w = (N.contatos || []).filter(function (c) {
      return c.tipo === "whatsapp" && c.principal === true && /^55\d{10,11}$/.test(String(c.numero || ""));
    });
    return w[0] || null;
  }

  /* Link tel: com código do país. */
  function linkTelefone(numero) {
    var d = String(numero).replace(/\D/g, "");
    if (!/^55\d{10,11}$/.test(d)) d = "55" + d;
    return "tel:+" + d;
  }

  N.util = {
    whatsappPrincipal: whatsappPrincipal,
    linkTelefone: linkTelefone,
    $: $,
    moeda: moeda,
    zero: zero,
    horaCheia: horaCheia,
    criar: criar,
    servicoPorId: servicoPorId,
    barbeiroPorId: barbeiroPorId,
    aviso: aviso
  };
})(window.Navalha);
