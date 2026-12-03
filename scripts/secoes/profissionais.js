/* Cartões da equipe de barbeiros. */
(function (N) {
  "use strict";
  var u = N.util, $ = u.$;
  var caixa = $("team");

  N.barbeiros.forEach(function (b) {
    var cartao = u.criar("article", "pro");
    cartao.appendChild(u.avatar(b.foto, b.nome.charAt(0), "avatar"));

    var cabecalho = u.criar("div");
    cabecalho.appendChild(u.criar("h3", null, b.nome));
    cabecalho.appendChild(u.criar("p", "role", b.funcao));
    cartao.appendChild(cabecalho);

    /* Prefere o resumo do banco (todas as aprovadas); sem ele, calcula pela lista que o site baixou. */
    var resumo = N.resumoAvaliacoes ? N.resumoAvaliacoes[b.id] : null;
    if (!resumo && !N.resumoAvaliacoes) {
      var notas = (N.avaliacoes || []).filter(function (a) { return a.barbeiroId === b.id; });
      if (notas.length) resumo = { total: notas.length, media: notas.reduce(function (t, a) { return t + a.notaBarbeiro; }, 0) / notas.length };
    }
    if (resumo && resumo.total > 0 && isFinite(resumo.media)) {
      var mediaTxt = resumo.media.toFixed(1).replace(".", ",");
      var qtd = resumo.total + (resumo.total === 1 ? " avaliação" : " avaliações");
      var linhaNota = u.criar("p", "pro-nota");
      linhaNota.setAttribute("aria-label", "Nota média " + mediaTxt + " de 5, em " + qtd);
      linhaNota.appendChild(u.criar("span", "estrelas", "★"));
      linhaNota.appendChild(document.createTextNode(" " + mediaTxt + " · " + qtd));
      cabecalho.appendChild(linhaNota);
    }

    cartao.appendChild(u.criar("p", null, b.bio));

    var etiquetas = u.criar("ul", "tags");
    b.especialidades.forEach(function (e) { etiquetas.appendChild(u.criar("li", null, e)); });
    cartao.appendChild(etiquetas);

    cartao.appendChild(u.criar("p", "hint", "Atende: " + b.dias));

    var botao = u.criar("button", "btn", "Agendar com " + b.nome.split(" ")[0]);
    botao.type = "button";
    botao.addEventListener("click", function () { N.agendamento.escolher(null, b.id); });
    cartao.appendChild(botao);

    caixa.appendChild(cartao);
  });
})(window.Navalha);
