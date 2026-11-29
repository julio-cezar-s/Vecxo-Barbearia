/* Alternância entre tema claro e escuro (lembra a escolha do visitante). */
(function (N) {
  "use strict";
  var $ = N.util.$;
  var raiz = document.documentElement;
  var CORES_BARRA = { dark: "#050506", light: "#f6f2e9" }; /* mesma cor do cabeçalho em cada tema */

  /* Pinta a barra do navegador/aplicativo com a cor do tema. */
  function pintarBarra(tema) {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta && CORES_BARRA[tema]) meta.setAttribute("content", CORES_BARRA[tema]);
  }

  try {
    var salvo = localStorage.getItem("navalha-tema");
    if (salvo === "dark" || salvo === "light") {
      raiz.setAttribute("data-theme", salvo);
      pintarBarra(salvo);
    }
  } catch (e) {}

  $("themeBtn").addEventListener("click", function () {
    var atual = raiz.getAttribute("data-theme");
    if (!atual) atual = "dark"; /* o padrão do site é o tema escuro (preto e dourado) */
    var proximo = atual === "dark" ? "light" : "dark";
    raiz.setAttribute("data-theme", proximo);
    pintarBarra(proximo);
    try { localStorage.setItem("navalha-tema", proximo); } catch (e) {}
  });
})(window.Navalha);
