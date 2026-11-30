// IQ Pro Digital — service worker (PWA)
// Prinsip: data sentiasa terkini. Halaman, skrip & gaya diambil dari rangkaian dahulu;
// salinan cache hanya digunakan bila tiada internet. Bayaran, log masuk, Supabase dan
// fungsi Netlify TIDAK pernah dicache.
const VERSION = "iq-v2";
const CORE = [
  "./", "./index.html", "./offline.html", "./akaun.html",
  "./theme.css", "./lib.js", "./app.js", "./i18n.js", "./i18n-en.js", "./product-detail.js", "./pwa.js",
  "./img/logo.png", "./img/logo-full.png", "./img/favicon.png", "./img/icons/icon-192.png",
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => Promise.all(CORE.map(u => c.add(u).catch(() => null)))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const NEVER = /\/\.netlify\/functions\/|\/config\.js$|\/sw\.js$|\/admin\.html$|\/bayaran\.html$|\/resit\.html$/;
const IMG = /\.(png|jpe?g|webp|gif|svg|ico)$/i;
const STATIC = /\.(css|js|webmanifest|woff2?)$/i;

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || NEVER.test(url.pathname)) return; // terus ke rangkaian

  // Halaman: rangkaian dahulu → cache → halaman luar talian
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then(res => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); } return res; })
      .catch(async () => (await caches.match(req, { ignoreSearch: true })) || (await caches.match("./offline.html"))));
    return;
  }
  // Gambar: cache dahulu, kemas kini di belakang
  if (IMG.test(url.pathname)) {
    e.respondWith(caches.open(VERSION).then(async c => {
      const hit = await c.match(req);
      const net = fetch(req).then(res => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  // CSS / JS: rangkaian dahulu supaya kemas kini terus sampai; cache bila luar talian
  if (STATIC.test(url.pathname)) {
    e.respondWith(fetch(req).then(res => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); } return res; })
      .catch(() => caches.match(req, { ignoreSearch: true })));
  }
});
