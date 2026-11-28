/* Tabela de preços com filtro por categoria. */
(function (N) {
  "use strict";
  var u = N.util, $ = u.$;
  var categoriaAtiva = "todos";

  function montarFiltros() {
    var caixa = $("chips");
    caixa.textContent = "";
    Object.keys(N.categorias).forEach(function (chave) {
      var b = u.criar("button", "chip", N.categorias[chave]);
      b.type = "button";
      b.setAttribute("aria-pressed", String(chave === categoriaAtiva));
      b.addEventListener("click", function () {
        categoriaAtiva = chave;
        montarFiltros();
        montarPrecos();
      });
      caixa.appendChild(b);
    });
  }

  function montarPrecos() {
    var lista = $("priceList");
    lista.textContent = "";

    N.servicos
      .filter(function (s) { return categoriaAtiva === "todos" || s.categoria === categoriaAtiva; })
      .forEach(function (s) {
        var li = u.criar("li", "price-row");

        var info = u.criar("div", "info");
        info.appendChild(u.criar("div", "price-name", s.nome));
        info.appendChild(u.criar("div", "price-desc", s.descricao));

        var duracao = u.criar("div", "price-meta", s.min + " min");
        var valor = u.criar("div", "price-value", u.moeda.format(s.preco));

        var botao = u.criar("button", "btn small", "Agendar");
        botao.type = "button";
        botao.setAttribute("aria-label", "Agendar " + s.nome);
        botao.addEventListener("click", function () { N.agendamento.escolher(s.id, null); });

        li.appendChild(info);
        li.appendChild(duracao);
        li.appendChild(valor);
        li.appendChild(botao);
        lista.appendChild(li);
      });
  }

  montarFiltros();
  montarPrecos();
})(window.Navalha);
