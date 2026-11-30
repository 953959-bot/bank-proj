/* RiskTracker · Service Worker
   - La app (index.html) se pide primero a internet para recibir siempre la última versión,
     y si no hay conexión se sirve la copia guardada.
   - Iconos y manifiesto: copia guardada + actualización en segundo plano.
   - Librerías de Firebase (gstatic): se guardan para que la app arranque sin conexión.
   - Firestore, login de Google, anuncios, etc. pasan directos (no se tocan). */
const VERSION = 'risktracker-v1';
const SHELL = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'];
const FB_LIBS = [
  'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js',
  'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js',
  'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js'
];

async function precacheModule(cache, url, seen) {
  if (seen.has(url)) return;
  seen.add(url);
  try {
    const r = await fetch(url, { mode: 'cors' });
    if (!r.ok) return;
    await cache.put(url, r.clone());
    const txt = await r.text();
    const re = /(?:from|import)\s*["']([^"']+\.js)["']/g;
    let m;
    while ((m = re.exec(txt))) {
      const u = new URL(m[1], url).href;
      if (u.startsWith('https://www.gstatic.com/firebasejs/')) await precacheModule(cache, u, seen);
    }
  } catch (_) { /* sin conexión durante la instalación: se cachea más tarde */ }
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await Promise.all(SHELL.map(u => cache.add(u).catch(() => {})));
    const seen = new Set();
    for (const u of FB_LIBS) await precacheModule(cache, u, seen);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

async function networkFirst(req) {
  const cache = await caches.open(VERSION);
  try {
    const res = await withTimeout(fetch(req), 5000);
    if (res && res.ok) {
      cache.put('./index.html', res.clone());
    }
    return res;
  } catch (_) {
    const hit = await cache.match('./index.html', { ignoreSearch: true });
    if (hit) return hit;
    throw _;
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(req);
  const net = fetch(req).then(res => { if (res && res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
  return hit || (await net) || Response.error();
}

async function cacheFirst(req) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && res.ok) cache.put(req, res.clone());
  return res;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const same = url.origin === self.location.origin;
  if (req.mode === 'navigate' || (same && url.pathname.endsWith('/index.html'))) {
    e.respondWith(networkFirst(req));
  } else if (same) {
    e.respondWith(staleWhileRevalidate(req));
  } else if (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
    e.respondWith(cacheFirst(req));
  }
  /* resto de peticiones externas: sin interceptar */
});
