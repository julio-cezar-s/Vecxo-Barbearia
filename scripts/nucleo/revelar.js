/* Entrada suave dos blocos ao rolar a página. Se algo falhar, tudo continua visível. */
(function () {
  "use strict";
  var raiz = document.documentElement;
  if (!("IntersectionObserver" in window)) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  var alvos = document.querySelectorAll(
    "main section .section-head, main section .chips, main section .price-list, main section .team, " +
    "main section .book-grid, main section .card, main section .faq, main section .faq-titulo, main section .note"
  );
  if (!alvos.length) return;

  raiz.classList.add("js-revelar");
  var observador = new IntersectionObserver(function (entradas) {
    entradas.forEach(function (e) {
      if (e.isIntersecting) {
        e.target.classList.add("visivel");
        observador.unobserve(e.target);
      }
    });
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.05 });

  Array.prototype.forEach.call(alvos, function (el, i) {
    el.setAttribute("data-revelar", "");
    el.style.transitionDelay = (i % 2) * 90 + "ms";
    observador.observe(el);
  });

  /* Rede de segurança: depois de 4 s nada fica escondido. */
  setTimeout(function () {
    Array.prototype.forEach.call(alvos, function (el) { el.classList.add("visivel"); });
  }, 4000);
})();
