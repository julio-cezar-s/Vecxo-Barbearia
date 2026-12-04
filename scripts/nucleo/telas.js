/* Telas por cartão: o início mostra só a abertura e os cartões; cada cartão abre a sua parte (#/agendar, #/servicos...).
   Funciona com o botão Voltar do celular e do aplicativo. Links antigos (#agendar, #horarios...) continuam valendo.
   Se este script falhar, o site volta a mostrar tudo (ver o aviso no <head> do index.html). */
(function (N) {
  "use strict";
  var raiz = document.documentElement;

  var ROTAS = {
    agendar: ["agendar"],
    servicos: ["servicos"],
    profissionais: ["profissionais"],
    avaliacoes: ["avaliacoes"],
    onde: ["horarios", "localizacao"],
    contato: ["contato"],
    vagas: ["vagas"],
    termos: ["termos"]
  };
  var LEGADO = { agendar: "agendar", servicos: "servicos", profissionais: "profissionais", horarios: "onde", localizacao: "onde", avaliacoes: "avaliacoes", contato: "contato", vagas: "vagas", termos: "termos" };

  var prontoParaConferir = false, ultima = null, anterior = null, navegou = false;

  function rotaDoEndereco() {
    var h = location.hash || "";
    if (h.indexOf("#/") === 0) {
      var r = h.slice(2).split(/[?\/]/)[0];
      return ROTAS[r] ? r : "inicio";
    }
    return LEGADO[h.slice(1)] || "inicio";
  }

  function disponivel(rota) {
    return ROTAS[rota].some(function (id) { var el = document.getElementById(id); return el && !el.hidden; });
  }

  /* Primeiro título (h2, ou h3 se não houver) VISÍVEL da tela: ignora cartões e seções escondidos. */
  function tituloDaTela(rota) {
    if (rota === "inicio") return document.querySelector("main h1");
    var achado = null;
    ROTAS[rota].some(function (id) {
      var sec = document.getElementById(id);
      if (!sec || sec.hidden) return false;
      achado = Array.prototype.filter.call(sec.querySelectorAll("h2, h3"), function (h) { return !h.closest("[hidden]"); })[0] || null;
      return !!achado;
    });
    return achado;
  }

  /* Só o início tem o h1. Nas outras telas o h1 fica escondido, e o leitor de tela ficaria sem título principal:
     o primeiro título da tela aberta ganha nível 1 (aria-level) e os demais descem um nível (h3 vira 2, h4 vira 3),
     para a sequência não pular de 1 para 3. Ao voltar ao início, tudo volta ao que a tag diz. */
  function marcarTituloPrincipal(rota) {
    Array.prototype.forEach.call(document.querySelectorAll("[data-nivel-tela]"), function (h) {
      h.removeAttribute("aria-level"); h.removeAttribute("data-nivel-tela");
    });
    var alvo = rota === "inicio" ? null : tituloDaTela(rota);
    if (!alvo) return;
    Array.prototype.forEach.call(document.querySelectorAll("h3, h4, h5, h6"), function (h) {
      h.setAttribute("aria-level", String(Number(h.tagName.charAt(1)) - 1)); h.setAttribute("data-nivel-tela", "");
    });
    alvo.setAttribute("aria-level", "1"); alvo.setAttribute("data-nivel-tela", "");
  }

  function focarTitulo(alvo, rolar) {
    if (!alvo) return;
    alvo.setAttribute("tabindex", "-1");
    try { alvo.focus(rolar ? undefined : { preventScroll: true }); } catch (e) { /* sem foco */ }
  }

  function mostrar(rota) {
    Object.keys(ROTAS).forEach(function (r) {
      ROTAS[r].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.classList.toggle("tela-ativa", r === rota);
      });
    });
    raiz.setAttribute("data-tela", rota);
  }

  /* Sobe na hora (o CSS do site rola suave, o que deixaria a tela parada no meio do caminho). */
  function irAoTopo() {
    var estilo = raiz.style, antigo = estilo.scrollBehavior;
    estilo.scrollBehavior = "auto";
    window.scrollTo(0, 0);
    estilo.scrollBehavior = antigo;
  }

  function atualizar(rolar) {
    var rota = rotaDoEndereco();
    /* Cartão de algo que não existe (ex.: vagas sem nenhuma anunciada): volta ao início. */
    if (rota !== "inicio" && prontoParaConferir && !disponivel(rota)) {
      location.replace("#/");
      return;
    }
    /* Link antigo (#agendar): troca pelo endereço novo sem criar passo extra no histórico. */
    if (rota !== "inicio" && (location.hash || "").indexOf("#/") !== 0) {
      try { history.replaceState(null, "", location.pathname + location.search + "#/" + rota); }
      catch (e) { location.replace("#/" + rota); return; }
    }
    var mudou = rota !== ultima;
    mostrar(rota);
    marcarTituloPrincipal(rota);
    if (mudou && rolar !== false) {
      irAoTopo();
      /* Leitor de tela: o foco vai ao título da tela nova (não ao do início, que já é a página). */
      if (rota !== "inicio") focarTitulo(tituloDaTela(rota), false);
      /* WebViews antigos ignoram preventScroll e rolam até o título, escondendo o botão Voltar: volta ao topo de novo. */
      irAoTopo();
      setTimeout(irAoTopo, 60);
    }
    ultima = rota;
  }

  window.addEventListener("hashchange", function () {
    navegou = true;
    anterior = ultima;
    atualizar();
  });

  /* "Pular para o conteúdo": leva o foco ao título da tela aberta. Não usa o #topo do href, porque o
     endereço #topo seria entendido como a rota "início" e trocaria de tela. O href só vale sem JavaScript. */
  var pular = document.querySelector(".pular-conteudo");
  if (pular) {
    pular.addEventListener("click", function (e) {
      e.preventDefault();
      focarTitulo(tituloDaTela(rotaDoEndereco()) || document.querySelector("main h1") || document.getElementById("topo"), true);
    });
  }

  var voltar = document.getElementById("voltarBtn");
  if (voltar) {
    voltar.addEventListener("click", function (e) {
      e.preventDefault();
      /* Se o passo anterior foi o início, "voltar" desfaz o passo (o botão Voltar do aparelho fica coerente). */
      if (navegou && anterior === "inicio" && history.length > 1) history.back();
      else location.hash = "#/";
    });
  }

  /* A barra "Voltar" fica fixa logo abaixo do cabeçalho: mede a altura real dele (muda no celular e no computador). */
  function medirCabecalho() {
    var cab = document.querySelector(".site-header");
    if (cab) raiz.style.setProperty("--altura-topo", cab.offsetHeight + "px");
  }
  window.addEventListener("resize", medirCabecalho);
  window.addEventListener("load", medirCabecalho);
  medirCabecalho();

  N.telas = {
    ir: function (rota) { location.hash = "#/" + rota; },
    /* iniciar.js avisa quando todas as seções já existem: aí dá para saber quais cartões têm conteúdo */
    pronto: function () { prontoParaConferir = true; atualizar(false); }
  };

  atualizar(false);
})(window.Navalha);
