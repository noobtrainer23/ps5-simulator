/*! coi-serviceworker — adapted from gzuidhof/coi-serviceworker v0.1.7 (MIT).
 * GitHub Pages cannot send COOP/COEP headers. This service worker adds
 * `Cross-Origin-Opener-Policy: same-origin` and
 * `Cross-Origin-Embedder-Policy: credentialless` to this site's own responses,
 * so the page becomes cross-origin isolated and embedded games can use
 * SharedArrayBuffer inside the PS5 game frame. */
if (typeof window === 'undefined') {
  self.addEventListener('install', () => self.skipWaiting());
  self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
  self.addEventListener('message', (event) => {
    if (event.data?.type !== 'deregister') return;
    self.registration.unregister()
      .then(() => self.clients.matchAll())
      .then((clients) => clients.forEach((client) => client.navigate(client.url)));
  });
  self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET') return;
    if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return;
    let url;
    try { url = new URL(request.url); } catch { return; }
    if (url.origin !== self.location.origin) return;
    event.respondWith(
      // Revalidate with the server so a site update is picked up on the next reload
      // instead of waiting for GitHub Pages' 10-minute HTTP cache to expire.
      fetch(request, { cache: 'no-cache' }).then((response) => {
        if (response.status === 0) return response;
        const headers = new Headers(response.headers);
        headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
        headers.set('Cross-Origin-Opener-Policy', 'same-origin');
        return new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers,
        });
      }).catch((error) => {
        console.error('COI fetch failed', error);
        return Response.error();
      })
    );
  });
} else {
  (() => {
    // Already isolated: the worker is doing its job (or the host sends the headers).
    if (window.crossOriginIsolated) {
      try { sessionStorage.removeItem('ps5-coi-reload'); } catch {}
      return;
    }
    if (window.crossOriginIsolated !== false) return;
    if (!window.isSecureContext || !navigator.serviceWorker) return;
    const script = document.currentScript;
    if (!script) return;
    const KEY = 'ps5-coi-reload';
    // Reload once so the page is fetched through the worker. The guard stops
    // a reload loop when the browser refuses to isolate the page.
    const reload = () => {
      try {
        if (sessionStorage.getItem(KEY)) return;
        sessionStorage.setItem(KEY, '1');
      } catch {
        return;
      }
      location.reload();
    };
    if (navigator.serviceWorker.controller) {
      reload();
      return;
    }
    navigator.serviceWorker.register(script.src).then((registration) => {
      registration.addEventListener('updatefound', () => {
        registration.installing?.addEventListener('statechange', () => {
          if (registration.active) reload();
        });
      });
      if (registration.active) reload();
      else navigator.serviceWorker.ready.then(reload);
    }).catch((error) => console.warn('COI service worker not registered:', error));
  })();
}
