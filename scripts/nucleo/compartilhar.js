/* Botão de compartilhar o site. Usa o menu de compartilhar do aparelho quando existe (celular e navegador);
   no aplicativo (WebView) e no computador, copia o link e avisa. */
(function (N) {
  "use strict";
  var u = N.util, $ = u.$;
  var botao = $("shareBtn");
  if (!botao) return;

  /* Endereço público do site. Só é usado quando a página não está num endereço de internet de verdade
     (arquivo aberto no computador, servidor local ou endereço interno do aplicativo). */
  var SITE_PADRAO = "https://vecxo-barbearia.juliocezar.workers.dev/";

  function urlDoSite() {
    var l = window.location;
    var internet = /^https?:$/.test(l.protocol) && !/^(localhost|127\.|10\.|192\.168\.)|androidplatform|appassets/i.test(l.hostname);
    return internet ? l.origin + l.pathname.replace(/index\.html$/, "") : SITE_PADRAO;
  }

  /* Copia com a área de transferência moderna; se não der, tenta o comando antigo com um campo escondido. */
  function copiar(texto) {
    var antigo = function () {
      var campo = document.createElement("textarea");
      campo.value = texto;
      campo.setAttribute("readonly", "");
      campo.style.cssText = "position:fixed;top:0;left:0;opacity:0;";
      document.body.appendChild(campo);
      campo.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      campo.remove();
      return ok;
    };
    var resultado = function (ok) { u.aviso(ok ? "Link copiado" : "Não foi possível copiar. Link: " + texto); };
    try {
      navigator.clipboard.writeText(texto).then(function () { resultado(true); }, function () { resultado(antigo()); });
    } catch (e) {
      resultado(antigo());
    }
  }

  botao.addEventListener("click", function () {
    var url = urlDoSite();
    if (typeof navigator.share === "function") {
      navigator.share({ title: "Vecxo Barbearia", text: "Vecxo Barbearia, em Cacoal. Veja os preços e agende seu horário:", url: url })
        .catch(function (erro) {
          if (erro && erro.name === "AbortError") return; /* a pessoa fechou o menu: não é erro */
          copiar(url);
        });
    } else {
      copiar(url);
    }
  });
})(window.Navalha);
