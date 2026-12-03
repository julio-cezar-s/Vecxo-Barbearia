/* Idiomas do site: português (Brasil), português (Portugal), inglês e espanhol.
   Como funciona: o site é escrito em português (Brasil). Ao escolher outro idioma, este script carrega o dicionário
   (scripts/idiomas/*.js) e troca os textos da página, inclusive os que os outros scripts criam depois (serviços, equipe,
   avisos, mensagens de erro). O texto original fica guardado, então voltar ao português restaura tudo.
   Texto que não está no dicionário (ex.: um serviço novo cadastrado no painel) continua em português, nunca some.
   As mensagens montadas para o WhatsApp da barbearia ficam sempre em português, porque quem lê é a barbearia. */
(function (N) {
  "use strict";

  var PADRAO = "pt-BR";
  var CHAVE = "vecxo-idioma";
  var IDIOMAS = {
    "pt-BR": { arquivo: "" },
    "pt-PT": { arquivo: "scripts/idiomas/pt-pt.js" },
    en: { arquivo: "scripts/idiomas/en.js" },
    es: { arquivo: "scripts/idiomas/es.js" }
  };
  var ATRIBUTOS = ["placeholder", "aria-label", "title", "alt"];
  /* Não traduz: scripts, estilos, listas nativas (o seletor do site mostra as opções), campos de texto e o que for translate="no". */
  var IGNORADOS = 'script,style,noscript,option,select,textarea,[translate="no"]';
  var BLOCO = "data-i18n-bloco";

  var atual = PADRAO;
  var dic = null;
  var textos = new WeakMap();   /* nó de texto -> { orig, mostrado } */
  var atributos = new WeakMap(); /* elemento -> { atributo: { orig, mostrado } } */
  var blocos = new WeakMap();   /* elemento -> { orig, mostrado } (frases com negrito/link no meio) */
  var observador = null;

  function norm(s) { return String(s).replace(/\s+/g, " ").trim(); }

  /* Procura a tradução de um texto já normalizado (dicionário, depois padrões); null = não tem. */
  function buscar(k) {
    if (Object.prototype.hasOwnProperty.call(dic.textos, k)) return dic.textos[k];
    var ps = dic.padroes || [];
    for (var i = 0; i < ps.length; i++) {
      var m = ps[i][0].exec(k);
      if (m) return ps[i][1](m, t);
    }
    /* "descrição · 40 min" e parecidos: traduz cada pedaço separado por " · " */
    if (k.indexOf(" · ") > 0) {
      var mudou = false;
      var partes = k.split(" · ").map(function (p) { var r = buscar(p); if (r != null) mudou = true; return r == null ? p : r; });
      if (mudou) return partes.join(" · ");
    }
    return null;
  }

  /* Traduz um texto em português para o idioma atual; sem tradução, devolve o mesmo texto. */
  function t(origem) {
    if (!dic || origem == null) return origem;
    var k = norm(origem);
    if (!k) return origem;
    var r = buscar(k);
    if (r == null) return origem;
    return /^\s*/.exec(origem)[0] + r + /\s*$/.exec(origem)[0];
  }

  function traduzindo() { return atual !== PADRAO && !!dic; }

  function guardarLer(mapa, chave, valorAtual) {
    var rec = mapa.get(chave);
    if (!rec) { rec = { orig: valorAtual, mostrado: valorAtual }; mapa.set(chave, rec); return { rec: rec, novo: true }; }
    if (valorAtual !== rec.mostrado) { rec.orig = valorAtual; return { rec: rec, novo: true }; } /* outro script reescreveu */
    return { rec: rec, novo: false };
  }

  function traduzirTexto(no, forcar) {
    var pai = no.parentElement;
    if (pai && pai.closest(IGNORADOS + ",[" + BLOCO + "]")) return;
    var r = guardarLer(textos, no, no.data);
    if (!r.novo && !forcar) return;
    var novo = traduzindo() ? t(r.rec.orig) : r.rec.orig;
    r.rec.mostrado = novo;
    if (no.data !== novo) no.data = novo;
  }

  function traduzirAtributo(el, nome, forcar) {
    if (!el.hasAttribute(nome)) return;
    var mapa = atributos.get(el);
    if (!mapa) { mapa = {}; atributos.set(el, mapa); }
    var valor = el.getAttribute(nome);
    var rec = mapa[nome];
    if (!rec) { rec = mapa[nome] = { orig: valor, mostrado: valor }; }
    else if (valor !== rec.mostrado) rec.orig = valor;
    else if (!forcar) return;
    var novo = traduzindo() ? t(rec.orig) : rec.orig;
    rec.mostrado = novo;
    if (valor !== novo) el.setAttribute(nome, novo);
  }

  function traduzirBloco(el, forcar) {
    var rec = blocos.get(el);
    if (!rec) { rec = { orig: el.innerHTML, mostrado: el.innerHTML }; blocos.set(el, rec); }
    else if (el.innerHTML !== rec.mostrado) rec.orig = el.innerHTML;
    else if (!forcar) return;
    var novo = rec.orig;
    if (traduzindo()) {
      var k = norm(rec.orig);
      if (Object.prototype.hasOwnProperty.call(dic.textos, k)) novo = dic.textos[k];
    }
    if (el.innerHTML !== novo) el.innerHTML = novo;
    rec.mostrado = el.innerHTML;
  }

  function varrer(no, forcar) {
    if (no.nodeType === 3) { traduzirTexto(no, forcar); return; }
    if (no.nodeType !== 1) return;
    if (no.matches(IGNORADOS)) {
      /* O conteúdo do campo de texto é do cliente e não se traduz, mas o placeholder dele é texto da página. */
      if (no.matches("textarea") && !no.closest('[translate="no"]')) ATRIBUTOS.forEach(function (a) { traduzirAtributo(no, a, forcar); });
      return;
    }
    var pai = no.parentElement;
    if (pai && pai.closest(IGNORADOS + ",[" + BLOCO + "]")) return;
    ATRIBUTOS.forEach(function (a) { traduzirAtributo(no, a, forcar); });
    if (no.hasAttribute(BLOCO)) { traduzirBloco(no, forcar); return; }
    for (var f = no.firstChild; f; f = f.nextSibling) varrer(f, forcar);
  }

  function observar() {
    if (observador || typeof MutationObserver !== "function") return;
    observador = new MutationObserver(function (lista) {
      if (!traduzindo()) return;
      lista.forEach(function (m) {
        if (m.type === "characterData") traduzirTexto(m.target, false);
        else if (m.type === "attributes") traduzirAtributo(m.target, m.attributeName, false);
        else m.addedNodes.forEach(function (n) { varrer(n, true); });
      });
    });
    observador.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATRIBUTOS });
  }

  /* ---------- carregar dicionário ---------- */
  var carregando = {};
  function carregar(codigo) {
    N.idiomas = N.idiomas || {};
    if (N.idiomas[codigo]) return Promise.resolve(N.idiomas[codigo]);
    if (carregando[codigo]) return carregando[codigo];
    carregando[codigo] = new Promise(function (ok, falha) {
      var s = document.createElement("script");
      s.src = IDIOMAS[codigo].arquivo;
      s.onload = function () { N.idiomas[codigo] ? ok(N.idiomas[codigo]) : falha(new Error("dicionário vazio")); };
      s.onerror = function () { falha(new Error("dicionário não carregou")); };
      document.head.appendChild(s);
    }).then(function (d) { carregando[codigo] = null; return d; }, function (e) { carregando[codigo] = null; throw e; });
    return carregando[codigo];
  }

  /* ---------- trocar de idioma ---------- */
  var botao, menu, itens;

  function marcarMenu() {
    if (!itens) return;
    itens.forEach(function (b) {
      var esse = b.getAttribute("data-idioma") === atual;
      b.setAttribute("aria-pressed", esse ? "true" : "false");
      b.classList.toggle("ativo", esse);
    });
  }

  function aplicar(codigo, dicionario) {
    atual = codigo;
    dic = codigo === PADRAO ? null : dicionario;
    document.documentElement.setAttribute("lang", codigo);
    if (traduzindo()) observar();
    varrer(document.documentElement, true);
    marcarMenu();
  }

  function guardar(codigo) {
    try { localStorage.setItem(CHAVE, codigo); } catch (e) { /* sem armazenamento: vale só nesta visita */ }
  }

  function definir(codigo, salvar) {
    if (!IDIOMAS[codigo]) codigo = PADRAO;
    if (codigo === PADRAO) { aplicar(PADRAO, null); if (salvar) guardar(codigo); return Promise.resolve(); }
    return carregar(codigo).then(function (d) {
      aplicar(codigo, d);
      if (salvar) guardar(codigo);
    }, function () {
      /* sem o dicionário (internet caiu): fica em português e avisa, sem quebrar nada */
      if (N.util && N.util.aviso) N.util.aviso("Não foi possível trocar o idioma agora. / Could not change the language.");
    });
  }

  function fecharMenu(devolverFoco) {
    if (!menu || menu.hidden) return;
    menu.hidden = true;
    botao.setAttribute("aria-expanded", "false");
    if (devolverFoco) botao.focus();
  }

  function iniciarMenu() {
    botao = document.getElementById("idiomaBtn");
    menu = document.getElementById("idiomaMenu");
    if (!botao || !menu) return;
    itens = Array.prototype.slice.call(menu.querySelectorAll("button[data-idioma]"));
    botao.hidden = false; /* sem JavaScript o botão não aparece (não faria nada) */
    botao.addEventListener("click", function () {
      var abrir = menu.hidden;
      menu.hidden = !abrir;
      botao.setAttribute("aria-expanded", abrir ? "true" : "false");
      if (abrir) { var ativo = menu.querySelector(".ativo") || itens[0]; if (ativo) ativo.focus(); }
    });
    itens.forEach(function (b) {
      b.addEventListener("click", function () {
        var codigo = b.getAttribute("data-idioma");
        fecharMenu(true);
        definir(codigo, true);
      });
    });
    menu.addEventListener("keydown", function (e) {
      var i = itens.indexOf(document.activeElement);
      if (e.key === "Escape") { e.preventDefault(); fecharMenu(true); }
      else if (e.key === "ArrowDown") { e.preventDefault(); itens[(i + 1) % itens.length].focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); itens[(i - 1 + itens.length) % itens.length].focus(); }
      else if (e.key === "Tab") fecharMenu(false);
    });
    document.addEventListener("click", function (e) {
      if (!menu.hidden && !document.getElementById("idiomaCaixa").contains(e.target)) fecharMenu(false);
    });
    marcarMenu();
  }

  function lembrado() {
    try { var v = localStorage.getItem(CHAVE); return IDIOMAS[v] ? v : PADRAO; } catch (e) { return PADRAO; }
  }

  N.idioma = {
    atual: function () { return atual; },
    definir: function (codigo) { return definir(codigo, true); },
    traduzir: t
  };

  iniciarMenu();
  var inicial = lembrado();
  if (inicial !== PADRAO) definir(inicial, false);
})(window.Navalha);
