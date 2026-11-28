/* Cliente mínimo do Supabase (só leitura e chamadas de função), sem bibliotecas externas. */
(function (N) {
  "use strict";

  var cfg = N.supabase || {};
  var ativo = !!(cfg.url && cfg.chave);
  var base = String(cfg.url || "").replace(/\/+$/, "");

  /* Faz a requisição com limite de tempo, para o site não travar se o banco demorar. */
  function requisitar(caminho, opcoes, limiteMs) {
    var controle = typeof AbortController === "function" ? new AbortController() : null;
    var temporizador = controle ? setTimeout(function () { controle.abort(); }, limiteMs || 6000) : null;
    var config = opcoes || {};
    config.headers = Object.assign({ apikey: cfg.chave, Authorization: "Bearer " + cfg.chave }, config.headers || {});
    if (controle) config.signal = controle.signal;

    return fetch(base + "/rest/v1/" + caminho, config).then(function (resposta) {
      clearTimeout(temporizador);
      return resposta.text().then(function (texto) {
        var dados = null;
        try { dados = texto ? JSON.parse(texto) : null; } catch (e) { /* resposta sem JSON */ }
        if (!resposta.ok) {
          var erro = new Error((dados && dados.message) || "Erro " + resposta.status);
          erro.status = resposta.status;
          throw erro;
        }
        return dados;
      });
    }, function (erro) {
      clearTimeout(temporizador);
      throw erro;
    });
  }

  /* Lê uma tabela. Exemplo: consultar("servicos?select=*&order=ordem") */
  function consultar(caminho) {
    return requisitar(caminho, { method: "GET" });
  }

  /* Chama uma função do banco. Exemplo: rpc("horarios_ocupados", { p_data: "2026-12-01" }) */
  function rpc(nome, argumentos) {
    return requisitar("rpc/" + nome, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(argumentos || {})
    });
  }

  N.banco = { ativo: ativo, consultar: consultar, rpc: rpc };
})(window.Navalha);
