/* Service worker de Platica Publica:
   Carcasa offline + tasas.json siempre network-first. Nunca cachea APIs de Google ni Gemini. */
const VERSION = 'platica-pub-v1.1.0';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './privacy.html',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/bolivar-coin.png',
  './icons/banesco-logo.png',
  './icons/bcv-logo.png',
  './icons/banks/banesco.png',
  './icons/banks/bdv.png',
  './icons/banks/mercantil.png',
  './icons/banks/provincial.png',
  './icons/banks/bnc.png',
  './icons/banks/bancamiga.png',
  './icons/banks/tesoro.png',
  './icons/banks/bancaribe.png',
  './icons/banks/bfc.png',
  './icons/banks/banplus.png',
  './icons/banks/bdt.png',
  './icons/banks/exterior.png',
  './icons/banks/plaza.png',
  './icons/banks/activo.png',
  './icons/banks/bvc.png',
  './icons/banks/zinli.png',
  './icons/banks/wally.png',
  './icons/banks/paypal.png',
  './icons/banks/airtm.png'
];
const CDN = 'https://cdn.jsdelivr.net/';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);

  if (req.method === 'POST' && url.origin === location.origin && url.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      try {
        const fd = await req.formData();
        const files = fd.getAll('capturas');
        const cache = await caches.open('platica-pub-shared');
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          if (f && typeof f.arrayBuffer === 'function') {
            await cache.put(new Request(`./__shared/${Date.now()}-${i}`), new Response(f, { headers: { 'Content-Type': f.type || 'image/jpeg' } }));
          }
        }
      } catch {}
      return Response.redirect('./?share=1', 303);
    })());
    return;
  }

  if (req.method !== 'GET') return;

  // Nunca cachear Google APIs, Apps Script, Gemini ni OAuth
  if (/(googleapis|google|gstatic|script\.google(usercontent)?)\.com$/.test(url.hostname)) return;

  // tasas.json: siempre red primero para recibir el corte diario más reciente
  if (url.origin === location.origin && url.pathname.endsWith('/tasas.json')) {
    e.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((r) => { const copy = r.clone(); caches.open(VERSION).then((c) => c.put('./tasas.json', copy)); return r; })
        .catch(() => caches.match('./tasas.json'))
    );
    return;
  }

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then((r) => { const copy = r.clone(); caches.open(VERSION).then((c) => c.put('./index.html', copy)); return r; })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  if (url.origin === location.origin || req.url.startsWith(CDN)) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => {
      if (r.ok || r.type === 'opaque') { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return r;
    })));
  }
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ('focus' in c) return c.focus(); }
    if (clients.openWindow) return clients.openWindow('./');
  }));
});
