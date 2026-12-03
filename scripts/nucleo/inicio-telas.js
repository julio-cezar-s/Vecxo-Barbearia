/* Roda já no <head>, antes de a página aparecer: marca que as telas por cartão estão ativas e qual abrir.
   Se o script das telas não assumir em 5 s, o site volta a mostrar tudo (nada fica escondido).
   Fica em arquivo próprio (e não dentro do HTML) para o site poder usar Content-Security-Policy sem script inline. */
(function () {
  var h = document.documentElement, m = /^#\/(\w+)/.exec(location.hash || "");
  h.className += " js-telas"; h.setAttribute("data-tela", m ? m[1] : "inicio");
  setTimeout(function () { if (!(window.Navalha && window.Navalha.telas)) h.className = h.className.replace(" js-telas", ""); }, 5000);
})();
