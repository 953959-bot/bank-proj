/* RiskTracker · Service Worker (v2)
   - Páginas HTML: primero internet (siempre la última versión); sin conexión, la copia guardada.
   - CSS, JS, fuentes e iconos propios: copia guardada + actualización en segundo plano.
   - Librerías de Firebase (gstatic): se guardan para que la app arranque sin conexión.
   - Firestore, login de Google, anuncios y analítica pasan directos (no se tocan).
   Cuando cambies archivos importantes, sube el número de VERSION para forzar la actualización. */
const VERSION = 'risktracker-v46';
const SHELL = [
  './', './index.html', './app.html', './calculadoras.html', './guia.html', './legal.html',
  './manifest.json', './favicon.svg', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png',
  './assets/site.css', './assets/site.js', './assets/config.js', './assets/logo.svg',
  './assets/nba.css', './assets/nba.js',
  './assets/fonts/inter-latin-400-normal.woff2', './assets/fonts/inter-latin-500-normal.woff2',
  './assets/fonts/inter-latin-600-normal.woff2', './assets/fonts/space-grotesk-latin-600-normal.woff2',
  './assets/fonts/barlow-condensed-700.woff2', './assets/fonts/barlow-condensed-800.woff2',
  './assets/fonts/space-grotesk-latin-700-normal.woff2'
];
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
    await Promise.all(SHELL.map(u => cache.add(new Request(u, { cache: 'reload' })).catch(() => {})));   // 'reload': nunca la copia vieja del navegador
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

/* Clave de caché sin ?query ni #hash, para que app.html?tab=stats use la copia de app.html */
function pageKey(req) {
  const u = new URL(req.url);
  u.search = ''; u.hash = '';
  if (u.pathname.endsWith('/')) u.pathname += 'index.html';
  return u.href;
}

async function networkFirst(req) {
  const cache = await caches.open(VERSION);
  const key = pageKey(req);
  try {
    const res = await withTimeout(fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }), 5000);
    if (res && res.ok) cache.put(key, res.clone());
    return res;
  } catch (_) {
    return (await cache.match(key)) ||
      (await cache.match(new URL('./app.html', self.location).href)) ||
      new Response('Sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(req);
  const net = fetch(req, { cache: 'no-cache' }).then(res => { if (res && res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
  return hit || (await net) || new Response('', { status: 504 });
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
  if (req.mode === 'navigate' || (same && url.pathname.endsWith('.html'))) {
    e.respondWith(networkFirst(req));
  } else if (same) {
    e.respondWith(staleWhileRevalidate(req));
  } else if (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
    e.respondWith(cacheFirst(req));
  }
  /* resto de peticiones externas: sin interceptar */
});
