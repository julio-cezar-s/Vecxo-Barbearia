/* Serviço que recebe as notificações do painel (avisos de agendamento novo ou cancelado).
   O navegador acorda este arquivo quando chega uma notificação, mesmo com o painel fechado.
   Toda notificação recebida PRECISA aparecer na tela (regra do Chrome), por isso sempre mostramos uma. */

self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (evento) { evento.waitUntil(self.clients.claim()); });

self.addEventListener("push", function (evento) {
  var dados = {};
  try {
    dados = evento.data ? evento.data.json() : {};
  } catch (e) {
    dados = { corpo: evento.data ? evento.data.text() : "" };
  }
  var titulo = dados.titulo || "Vecxo Barbearia";
  var opcoes = {
    body: dados.corpo || "Abra o painel para ver.",
    icon: "/imagens/icone-192.png",
    tag: dados.tag || undefined,
    renotify: !!dados.tag,
    data: { url: dados.url || "./" }
  };
  evento.waitUntil(self.registration.showNotification(titulo, opcoes));
});

/* Ao tocar na notificação: volta para o painel que já está aberto ou abre um novo. */
self.addEventListener("notificationclick", function (evento) {
  evento.notification.close();
  var destino = new URL((evento.notification.data && evento.notification.data.url) || "./", self.registration.scope).href;
  evento.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (janelas) {
      for (var i = 0; i < janelas.length; i++) {
        if (janelas[i].url.indexOf(self.registration.scope) === 0 && "focus" in janelas[i]) return janelas[i].focus();
      }
      return self.clients.openWindow(destino);
    })
  );
});
