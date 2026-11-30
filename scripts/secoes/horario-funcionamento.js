/* Aviso "aberto agora" no topo e tabela de horários de funcionamento.
   Horário e localização estão DESLIGADOS por enquanto: horário e endereço são passados ao cliente quando ele agenda.
   Para ligar de novo: troque MOSTRAR_HORARIOS para true e tire o atributo "hidden" do cartão do topo (hero-card),
   do cartão "Funcionamento" e da seção #localizacao no index.html. */
(function (N) {
  "use strict";
  var u = N.util, $ = u.$;
  var MOSTRAR_HORARIOS = false;

  /* Dia da semana e minutos desde 0h, no fuso da barbearia. */
  function agoraNaLoja() {
    var partes = new Intl.DateTimeFormat("en-US", {
      timeZone: N.config.fusoHorario, weekday: "short", hour: "numeric", minute: "numeric", hour12: false
    }).formatToParts(new Date());
    var m = {};
    partes.forEach(function (p) { m[p.type] = p.value; });
    var dia = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[m.weekday];
    return { dia: dia, minutos: (parseInt(m.hour, 10) % 24) * 60 + parseInt(m.minute, 10) };
  }

  /* Texto com o próximo dia em que a barbearia abre. */
  function proximaAbertura(dia) {
    for (var i = 1; i <= 7; i++) {
      var d = (dia + i) % 7, h = N.horarios[d];
      if (h) return " Voltamos " + (i === 1 ? "amanhã" : N.dias[d].toLowerCase()) + ", às " + u.horaCheia(h[0]) + ".";
    }
    return "";
  }

  function mostrarSituacao() {
    var agora = agoraNaLoja();
    var h = N.horarios[agora.dia];
    var aberto = false, texto, horas;

    if (h) {
      aberto = agora.minutos >= h[0] * 60 && agora.minutos < h[1] * 60;
      horas = "Hoje, das " + u.horaCheia(h[0]) + " às " + u.horaCheia(h[1]) + ".";
      if (aberto) texto = "Aberto agora";
      else if (agora.minutos < h[0] * 60) texto = "Abre hoje às " + u.horaCheia(h[0]);
      else texto = "Fechado por hoje";
    } else {
      texto = "Fechado hoje";
      horas = "Hoje não abrimos." + proximaAbertura(agora.dia);
    }

    $("heroStatus").setAttribute("data-open", String(aberto));
    $("heroStatusText").textContent = texto;
    $("heroToday").textContent = N.dias[agora.dia];
    $("heroHours").textContent = horas;
  }

  function montarTabela() {
    var corpo = $("hoursTable").tBodies[0];
    var hoje = agoraNaLoja().dia;
    [1, 2, 3, 4, 5, 6, 0].forEach(function (d) {
      var tr = document.createElement("tr");
      if (d === hoje) tr.className = "today";
      var th = u.criar("th", null, N.dias[d]);
      th.scope = "row";
      var h = N.horarios[d];
      var td = u.criar("td", null, h ? u.horaCheia(h[0]) + " às " + u.horaCheia(h[1]) : "Fechado");
      tr.appendChild(th);
      tr.appendChild(td);
      corpo.appendChild(tr);
    });
  }

  /* Rodapé: agrupa dias seguidos com o mesmo horário (ex.: "Seg a sex: 9h às 19h"). */
  function montarRodape() {
    var lista = $("rodapeAtendimento");
    var grupos = [];
    [1, 2, 3, 4, 5, 6, 0].forEach(function (d) {
      if (!MOSTRAR_HORARIOS) return;
      var h = N.horarios[d];
      var chave = h ? h[0] + "-" + h[1] : "fechado";
      var ultimo = grupos[grupos.length - 1];
      if (ultimo && ultimo.chave === chave) ultimo.dias.push(d);
      else grupos.push({ chave: chave, h: h, dias: [d] });
    });

    lista.textContent = "";
    grupos.forEach(function (g) {
      var nome = g.dias.length === 1
        ? N.dias[g.dias[0]]
        : N.dias[g.dias[0]].slice(0, 3) + " a " + N.dias[g.dias[g.dias.length - 1]].slice(0, 3).toLowerCase();
      var horas = g.h ? u.horaCheia(g.h[0]) + " às " + u.horaCheia(g.h[1]) : "fechado";
      lista.appendChild(u.criar("li", null, nome + ": " + horas));
    });
    (N.contatos || []).forEach(function (c) {
      if (!c || !c.exibicao) return;
      var nome = c.rotulo ? c.rotulo : (c.tipo === "whatsapp" ? "WhatsApp" : "Telefone");
      lista.appendChild(u.criar("li", null, nome + ": " + c.exibicao));
    });
  }

  mostrarSituacao();
  montarRodape();
  setInterval(mostrarSituacao, 60000);
  montarTabela();
})(window.Navalha);
