/* Carrega as fontes do Google sem travar a abertura da página.
   Antes, o CSS das fontes bloqueava tudo: em internet lenta (ou no aplicativo) a tela ficava preta até ele chegar.
   Agora o texto aparece na hora com fonte do aparelho e troca para Cinzel/Manrope quando elas chegam. */
(function () {
  "use strict";
  var l = document.createElement("link");
  l.rel = "stylesheet";
  l.href = "https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700;800&family=Manrope:wght@400;500;600;700;800&display=swap";
  document.head.appendChild(l);
})();
