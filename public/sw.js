// Service worker: guarda os arquivos essenciais para o modo solo funcionar offline.
const VERSION = 'presidente-v1.0.0';
const ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/app.js',
  './js/engine.js',
  './js/ai.js',
  './js/storage.js',
  './js/stats.js',
  './js/audio.js',
  './js/avatars.js',
  './js/cards.js',
  './js/net.js',
  './js/config.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // cache: 'reload' evita copiar versões antigas do cache HTTP
    await cache.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('presidente-') && k !== VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/') || url.pathname.endsWith('/ws')) return; // multiplayer: sempre rede
  if (req.mode === 'navigate') {
    // abre do cache (inclusive com ?sala=CODIGO); atualiza em segundo plano
    event.respondWith((async () => {
      const cache = await caches.open(VERSION);
      const cached = await cache.match('./index.html');
      const net = fetch(req).then((r) => { if (r.ok) cache.put('./index.html', r.clone()); return r; }).catch(() => null);
      return cached || (await net) || new Response('Offline', { status: 503 });
    })());
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const r = await fetch(req);
      if (r.ok && url.pathname.match(/\.(js|css|png|svg|webmanifest|html)$/)) cache.put(req, r.clone());
      return r;
    } catch {
      return new Response('', { status: 504 });
    }
  })());
});

// A página pergunta se TODOS os arquivos essenciais estão guardados antes de anunciar "offline".
self.addEventListener('message', (event) => {
  if (!event.data || event.data.type !== 'verify') return;
  const port = event.ports[0];
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    const missing = [];
    for (const a of ASSETS) if (!(await cache.match(a))) missing.push(a);
    port.postMessage({ ok: missing.length === 0, missing, count: ASSETS.length - missing.length, version: VERSION });
  })());
});
