/* Menu de navegação do celular: abre pelo botão e fecha ao tocar fora, rolar a página ou apertar Esc. */
(function (N) {
  "use strict";
  var $ = N.util.$;
  var nav = $("nav");
  var botao = $("menuBtn");

  /* mesmo limite do cabeçalho em estilos/componentes/cabecalho.css */
  function ehCelular() { return window.matchMedia("(max-width: 1320px)").matches; }
  function estaAberto() { return botao.getAttribute("aria-expanded") === "true"; }

  function definirMenu(aberto) {
    botao.setAttribute("aria-expanded", String(aberto));
    nav.hidden = ehCelular() ? !aberto : false;
  }

  definirMenu(false);

  botao.addEventListener("click", function () { definirMenu(!estaAberto()); });

  nav.addEventListener("click", function (e) {
    if (e.target.tagName === "A") definirMenu(false);
  });

  window.addEventListener("resize", function () { definirMenu(false); });

  document.addEventListener("click", function (e) {
    if (!estaAberto()) return;
    if (nav.contains(e.target) || botao.contains(e.target)) return;
    definirMenu(false);
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && estaAberto()) {
      definirMenu(false);
      botao.focus();
    }
  });

  window.addEventListener("scroll", function () {
    if (estaAberto()) definirMenu(false);
  }, { passive: true });
})(window.Navalha);
