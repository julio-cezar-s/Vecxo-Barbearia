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

    var notas = (N.avaliacoes || []).filter(function (a) { return a.barbeiroId === b.id; });
    if (notas.length) {
      var media = notas.reduce(function (t, a) { return t + a.notaBarbeiro; }, 0) / notas.length;
      var mediaTxt = media.toFixed(1).replace(".", ",");
      var linhaNota = u.criar("p", "pro-nota");
      linhaNota.setAttribute("aria-label", "Nota média " + mediaTxt + " de 5, em " + notas.length + (notas.length === 1 ? " avaliação" : " avaliações"));
      linhaNota.appendChild(u.criar("span", "estrelas", "★"));
      linhaNota.appendChild(document.createTextNode(" " + mediaTxt + " · " + notas.length + (notas.length === 1 ? " avaliação" : " avaliações")));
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
