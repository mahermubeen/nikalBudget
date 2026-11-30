// Kill switch for the retired service worker (audit finding F-024).
//
// An earlier version cached the app shell and served stale bundles. Browsers that
// installed it keep checking this URL for updates; this version has no fetch handler,
// deletes every cache, unregisters itself and reloads open tabs, so old installs get
// the live app again. client/src/main.tsx also unregisters any worker on load.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
      await self.registration.unregister();
      const windows = await self.clients.matchAll({ type: "window" });
      for (const client of windows) client.navigate(client.url);
    })(),
  );
});
