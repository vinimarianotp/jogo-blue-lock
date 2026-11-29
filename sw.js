// Este endereço já hospedou outro jogo, que instalava um modo offline no navegador de quem jogava.
// Este arquivo só existe pra desligar aquele modo antigo: apaga o que ele guardou e se desinstala.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const chave of await caches.keys()) await caches.delete(chave);
      await self.registration.unregister();
      for (const aba of await self.clients.matchAll({ type: 'window' })) aba.navigate(aba.url);
    })()
  );
});
