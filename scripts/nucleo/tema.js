/* Alternância entre tema claro e escuro (lembra a escolha do visitante). */
(function (N) {
  "use strict";
  var $ = N.util.$;
  var raiz = document.documentElement;

  try {
    var salvo = localStorage.getItem("navalha-tema");
    if (salvo) raiz.setAttribute("data-theme", salvo);
  } catch (e) {}

  $("themeBtn").addEventListener("click", function () {
    var atual = raiz.getAttribute("data-theme");
    if (!atual) atual = "dark"; /* o padrão do site é o tema escuro (preto e dourado) */
    var proximo = atual === "dark" ? "light" : "dark";
    raiz.setAttribute("data-theme", proximo);
    try { localStorage.setItem("navalha-tema", proximo); } catch (e) {}
  });
})(window.Navalha);
