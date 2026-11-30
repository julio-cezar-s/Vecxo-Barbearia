/* Espera os dados chegarem (do Supabase ou do configuracao.js) e só então monta as seções. */
(function (N) {
  "use strict";

  var secoes = [
    "scripts/secoes/horario-funcionamento.js",
    "scripts/secoes/agendamento.js",
    "scripts/secoes/servicos.js",
    "scripts/secoes/profissionais.js",
    "scripts/secoes/avaliacoes.js",
    "scripts/secoes/vagas.js",
    "scripts/secoes/contato.js"
  ];

  function carregarSecoes() {
    /* async = false mantém a ordem de execução, mesmo carregando em paralelo. */
    secoes.forEach(function (caminho) {
      var s = document.createElement("script");
      s.src = caminho;
      s.async = false;
      document.body.appendChild(s);
    });
  }

  N.carregarDados().then(carregarSecoes);
})(window.Navalha);
