/* Lucky Game - service worker cleanup.
 *
 * Older versions of the site registered a cache-first service worker. That
 * made HTML/CSS/JS updates invisible until visitors manually cleared their
 * browser data. This worker replaces the old one, deletes every cache and
 * unregisters itself so the site always loads fresh files from the server.
 */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));

    await self.registration.unregister();

    const clients = await self.clients.matchAll({ type: 'window' });
    clients.forEach((client) => client.postMessage({ type: 'LUCKY_GAME_SW_CLEANED' }));
  })());
});
