/* Seletor bonito para listas (serviço e profissional): troca a lista nativa do aparelho por um painel no estilo do site,
   com nome, descrição, duração e valor bem organizados. O <select> original continua na página (escondido) e é ele
   que guarda o valor, então o resto do código não muda. Sem JavaScript, o <select> comum continua funcionando. */
(function (N) {
  "use strict";
  var u = N.util;

  /* Cada <option> pode trazer: data-nome, data-descricao, data-meta (ex.: "40 min"), data-preco e data-grupo. */
  function criarSeletor(select) {
    if (!select || select.getAttribute("data-seletor") === "pronto") return null;
    select.setAttribute("data-seletor", "pronto");

    var rotulo = document.querySelector('label[for="' + select.id + '"]');
    var caixa = u.criar("div", "seletor" + (select.getAttribute("data-layout") === "grade" ? " seletor-grade" : ""));
    var botao = u.criar("button", "seletor-botao");
    botao.type = "button";
    botao.id = select.id + "Botao";
    botao.setAttribute("aria-haspopup", "listbox");
    botao.setAttribute("aria-expanded", "false");
    if (rotulo) { rotulo.setAttribute("for", botao.id); rotulo.id = rotulo.id || select.id + "Rotulo"; botao.setAttribute("aria-labelledby", rotulo.id + " " + botao.id); }

    var textoBotao = u.criar("span", "seletor-texto");
    var nomeBotao = u.criar("span", "seletor-nome");
    var detalheBotao = u.criar("span", "seletor-detalhe");
    textoBotao.appendChild(nomeBotao);
    textoBotao.appendChild(detalheBotao);
    var precoBotao = u.criar("span", "seletor-preco");
    var seta = u.criar("span", "seletor-seta");
    seta.setAttribute("aria-hidden", "true");
    /* Lista com fotos (profissionais): o círculo com a foto ou a inicial aparece no botão e em cada opção. */
    var comFotos = select.getAttribute("data-fotos") === "sim";
    var fotoBotao = null;
    if (comFotos) { fotoBotao = u.criar("span", "seletor-foto-lugar"); botao.appendChild(fotoBotao); }
    botao.appendChild(textoBotao);
    botao.appendChild(precoBotao);
    botao.appendChild(seta);

    var fundo = u.criar("div", "seletor-fundo");
    fundo.hidden = true;
    var painel = u.criar("div", "seletor-painel");
    painel.id = select.id + "Lista";
    painel.setAttribute("role", "listbox");
    if (rotulo) painel.setAttribute("aria-labelledby", rotulo.id);
    painel.hidden = true;
    botao.setAttribute("aria-controls", painel.id);

    select.classList.add("seletor-nativo");
    select.tabIndex = -1;
    select.setAttribute("aria-hidden", "true");
    select.parentNode.insertBefore(caixa, select);
    caixa.appendChild(select);
    caixa.appendChild(botao);
    caixa.appendChild(fundo);
    caixa.appendChild(painel);

    var itens = [];

    function dados(o) {
      var d = o.dataset || {};
      return { valor: o.value, nome: d.nome || o.textContent, descricao: d.descricao || "", meta: d.meta || "", preco: d.preco || "", grupo: d.grupo || "", foto: d.foto || "", inicial: d.inicial || "" };
    }

    /* Monta a lista a partir das opções atuais do <select>. */
    function montar() {
      painel.textContent = "";
      itens = [];
      var grupoAtual = null;
      Array.prototype.forEach.call(select.options, function (o, i) {
        if (o.value === "") return; /* a opção vazia ("Escolha...") serve só de texto de espaço reservado */
        var d = dados(o);
        if (d.grupo && d.grupo !== grupoAtual) {
          grupoAtual = d.grupo;
          var cab = u.criar("div", "seletor-grupo", d.grupo);
          cab.setAttribute("role", "presentation");
          painel.appendChild(cab);
        }
        var item = u.criar("div", "seletor-item");
        item.id = painel.id + "-" + i;
        item.tabIndex = -1;
        item.setAttribute("role", "option");
        item.setAttribute("data-valor", d.valor);
        if (comFotos) item.appendChild(u.avatar(d.foto, d.inicial, "seletor-foto"));
        var corpo = u.criar("span", "seletor-item-corpo");
        corpo.appendChild(u.criar("span", "seletor-item-nome", d.nome));
        if (d.descricao) corpo.appendChild(u.criar("span", "seletor-item-desc", d.descricao));
        item.appendChild(corpo);
        var lado = u.criar("span", "seletor-item-lado");
        if (d.preco) lado.appendChild(u.criar("span", "seletor-item-preco", d.preco));
        if (d.meta) lado.appendChild(u.criar("span", "seletor-item-meta", d.meta));
        item.appendChild(lado);
        item.addEventListener("click", function () { escolher(d.valor); });
        painel.appendChild(item);
        itens.push(item);
      });
      sincronizar();
    }

    /* Mostra no botão o que está escolhido no <select>. */
    function sincronizar() {
      var o = select.options[select.selectedIndex];
      var d = o ? dados(o) : { nome: "", descricao: "", meta: "", preco: "" };
      var vazio = !o || o.value === "";
      botao.classList.toggle("vazio", vazio);
      /* sem nenhuma opção para escolher (ex.: dia fechado), o botão fica desativado */
      var semOpcoes = itens.length === 0;
      botao.disabled = semOpcoes;
      if (semOpcoes && aberto()) fechar(false);
      if (fotoBotao) {
        fotoBotao.textContent = "";
        if (!vazio) fotoBotao.appendChild(u.avatar(d.foto, d.inicial, "seletor-foto"));
        fotoBotao.hidden = vazio;
      }
      nomeBotao.textContent = d.nome;
      detalheBotao.textContent = [d.descricao, d.meta].filter(Boolean).join(" · ");
      detalheBotao.hidden = !detalheBotao.textContent;
      precoBotao.textContent = d.preco;
      precoBotao.hidden = !d.preco;
      itens.forEach(function (item) {
        var marcado = item.getAttribute("data-valor") === select.value;
        item.setAttribute("aria-selected", marcado ? "true" : "false");
        item.classList.toggle("marcado", marcado);
      });
    }

    function escolher(valor) {
      var mudou = select.value !== valor;
      select.value = valor;
      sincronizar();
      fechar(true);
      if (mudou) select.dispatchEvent(new Event("change", { bubbles: true }));
    }

    function aberto() { return !painel.hidden; }

    function abrir() {
      if (aberto()) return;
      painel.hidden = false;
      fundo.hidden = false;
      caixa.classList.add("aberto");
      botao.setAttribute("aria-expanded", "true");
      var atual = itens.filter(function (i) { return i.getAttribute("data-valor") === select.value; })[0] || itens[0];
      if (atual) {
        atual.focus({ preventScroll: true });
        painel.scrollTop = Math.max(0, atual.offsetTop - painel.clientHeight / 2 + atual.offsetHeight / 2);
      }
    }

    function fechar(devolverFoco) {
      if (!aberto()) return;
      painel.hidden = true;
      fundo.hidden = true;
      caixa.classList.remove("aberto");
      botao.setAttribute("aria-expanded", "false");
      if (devolverFoco) botao.focus();
    }

    botao.addEventListener("click", function () { aberto() ? fechar(true) : abrir(); });
    botao.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); abrir(); }
    });
    fundo.addEventListener("click", function () { fechar(true); });
    document.addEventListener("click", function (e) { if (aberto() && !caixa.contains(e.target)) fechar(false); });
    painel.addEventListener("keydown", function (e) {
      var i = itens.indexOf(document.activeElement);
      if (e.key === "Escape") { e.preventDefault(); fechar(true); }
      else if (e.key === "ArrowDown") { e.preventDefault(); itens[Math.min(itens.length - 1, i + 1)].focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); itens[Math.max(0, i - 1)].focus(); }
      else if (e.key === "Home") { e.preventDefault(); itens[0].focus(); }
      else if (e.key === "End") { e.preventDefault(); itens[itens.length - 1].focus(); }
      else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (i >= 0) escolher(itens[i].getAttribute("data-valor")); }
      else if (e.key === "Tab") fechar(false);
    });
    /* Se o valor for trocado por outro código (botões "Agendar" dos serviços), o botão acompanha. */
    select.addEventListener("change", sincronizar);

    montar();
    return { atualizar: montar, sincronizar: sincronizar };
  }

  N.seletor = criarSeletor;
})(window.Navalha);
