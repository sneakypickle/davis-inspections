// Davis Home Inspections - Radon Field Tool Offline Service Worker (v6)
// Scoped strictly to /radon/ so it never collides with the root Field App sw.js.
// Caches /radon/index.html, manifest, icon, and core CDN libraries (Tailwind, Chart.js, jsPDF,
// Supabase JS, Leaflet) so the app opens and generates PDFs with zero cell signal.
// Never intercepts Supabase API/storage, Open-Meteo weather, or geocoding requests.

const CACHE_NAME = 'dhi-radon-shell-v6';
const SHELL_URLS = [
  './',
  './index.html',
  './radon-manifest.json',
  './radon-icon-512.png',
  'https://cdn.tailwindcss.com/3.4.17',
  'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js',
  'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.47.10/dist/umd/supabase.min.js',
  'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js',
  'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css'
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
      Promise.all(keys.filter((k) => k.startsWith('dhi-radon-shell-') && k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Never intercept Supabase backend, weather APIs, geocoders, or map tiles
  if (
    url.hostname.endsWith('supabase.co') ||
    url.hostname.includes('open-meteo.com') ||
    url.hostname.includes('openstreetmap.org') ||
    url.hostname.includes('bigdatacloud.net') ||
    url.hostname.includes('arcgisonline.com')
  ) {
    return;
  }

  const isRadonShell =
    url.pathname === '/radon' ||
    url.pathname === '/radon/' ||
    url.pathname.endsWith('/radon/index.html') ||
    url.pathname.endsWith('/radon/radon-manifest.json') ||
    url.pathname.endsWith('/radon/radon-icon-512.png') ||
    url.hostname === 'cdn.tailwindcss.com' ||
    url.hostname === 'cdn.jsdelivr.net';

  if (!isRadonShell) return;

  // Network-first when online so updates land immediately, falling back to cache offline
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
