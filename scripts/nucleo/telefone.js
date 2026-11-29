/* Confere se um telefone brasileiro é real (celular ou fixo, com DDD válido).
   Aceita digitado de qualquer jeito: "(69) 99273-6701", "69992736701", "+55 69 99273-6701", "069 9 9273 6701".
   Devolve { ok, digitos } quando está certo (digitos = DDD + número, sem +55) ou { ok: false, vazio, motivo } quando não. */
(function (N) {
  "use strict";

  /* DDDs que existem no Brasil */
  var DDDS = ("11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 " +
    "51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99").split(" ");

  /* Sequências óbvias de quem inventa um número */
  var SEQUENCIAS = ["12345678", "123456789", "87654321", "987654321", "23456789", "98765432"];

  function validar(texto) {
    var bruto = String(texto == null ? "" : texto).trim();
    if (!bruto) return { ok: false, vazio: true, motivo: "vazio" };

    /* Letras e símbolos estranhos: número errado na hora */
    if (/[^\d\s()+.\-]/.test(bruto)) return { ok: false, motivo: "caracteres" };

    var d = bruto.replace(/\D/g, "");
    var temMais = bruto.charAt(0) === "+";

    if (temMais && d.slice(0, 2) !== "55") return { ok: false, motivo: "pais" };
    if ((temMais || d.length >= 12) && d.slice(0, 2) === "55" && (d.length === 12 || d.length === 13)) d = d.slice(2);
    if (d.charAt(0) === "0" && (d.length === 11 || d.length === 12)) d = d.slice(1); /* 0 + DDD */

    if (d.length < 10) return { ok: false, motivo: "curto" };
    if (d.length > 11) return { ok: false, motivo: "longo" };
    if (DDDS.indexOf(d.slice(0, 2)) < 0) return { ok: false, motivo: "ddd" };

    var numero = d.slice(2);
    if (d.length === 11 && numero.charAt(0) !== "9") return { ok: false, motivo: "celular" }; /* celular tem 9 na frente */
    if (d.length === 10 && !/[2-5]/.test(numero.charAt(0))) return { ok: false, motivo: "fixo" }; /* fixo começa com 2 a 5 */
    if (/^(\d)\1+$/.test(numero)) return { ok: false, motivo: "repetido" };
    if (SEQUENCIAS.indexOf(numero) >= 0 || SEQUENCIAS.indexOf(numero.slice(1)) >= 0) return { ok: false, motivo: "sequencia" };

    return { ok: true, digitos: d };
  }

  N.telefone = { validar: validar };
})(window.Navalha);
