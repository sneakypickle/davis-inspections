// Davis Home Inspections - Field App Offline Service Worker (v87)
// Caches inspect.html and its core CDN libraries so the Field App still opens
// if the browser reloads in a zero-signal basement or rural property.
// Never intercepts Supabase API/storage requests or non-GET requests.

const CACHE_NAME = 'dhi-field-shell-v2.0.80-ai';
const SHELL_URLS = [
  './inspect.html',
  './field-manifest.json',
  './index.html',
  './portal-test.html',
  './portal-manifest.json',
  'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
  './dhi_favicon_badge.png',
  './field-icon-192.png',
  './field-icon-512.png',
  'https://cdn.tailwindcss.com',
  'https://cdn.tailwindcss.com/3.4.17',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.47.10/dist/umd/supabase.min.js',
  'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        SHELL_URLS.map((url) =>
          fetch(url, { mode: url.startsWith('http') ? 'cors' : 'same-origin' })
            .then((res) => { if (res && (res.ok || res.type === 'opaque')) return cache.put(url, res); })
            .catch(() => {})
        )
      )
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('dhi-field-shell-') && k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  // Never intercept standalone Radon PWA (/radon/ has its own radon-sw.js)
  if (url.pathname.startsWith('/radon/')) {
    return;
  }
  // Never intercept Supabase backend, weather APIs, or external lookups
  if (url.hostname.endsWith('supabase.co') || url.hostname.includes('weather.gov') || url.hostname.includes('open-meteo.com')) {
    return;
  }

  const isAppShell =
    url.pathname === '/' ||
    url.pathname.endsWith('/index.html') ||
    url.pathname.endsWith('/portal-test.html') ||
    url.pathname.endsWith('/portal-manifest.json') ||
    url.pathname.endsWith('/inspect.html') ||
    url.pathname.endsWith('/field-manifest.json') ||
    url.pathname.endsWith('/dhi_favicon_badge.png') ||
    url.pathname.endsWith('/field-icon-192.png') ||
    url.pathname.endsWith('/field-icon-512.png') ||
    url.hostname === 'cdn.tailwindcss.com' ||
    url.hostname === 'cdn.jsdelivr.net';

  if (!isAppShell) return;

  // Network-first so updates always land when online, falling back to cache when offline
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && (res.ok || res.type === 'opaque')) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
