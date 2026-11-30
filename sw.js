/* Offline shell for the cockpit. Network first (always the newest file when online), cached copy when offline.
   Never caches or touches Fyers API / socket traffic.
   data/*.json is fetched no-store and stored only as an offline fallback of the last good copy — not pinned at install.
   v6: bump fy_v5.css/js cache-bust, rewrite old v5 hooks, purge prior caches. auth_code skip unchanged. */
const C = 'cockpit-v5-20261130v6';
const VER = '20261130v6';
const HOOK = '\n<link rel="stylesheet" href="css/fy_v5.css?v=' + VER + '">\n<script src="js/fy_v5.js?v=' + VER + '" defer></script>\n';

function isClassic(u){ return /\/classic(?:\.html)?$/i.test(u.pathname); }
function isIndex(u){ return u.pathname.endsWith('/') || /\/index\.html$/i.test(u.pathname); }
function isFyV5(u){ return /\/(css|js)\/fy_v5\.(css|js)$/i.test(u.pathname); }

function bumpHooks(t){
  t = t.replace(/css\/fy_v5\.css\?v=[^"'\s>]+/g, 'css/fy_v5.css?v=' + VER);
  t = t.replace(/js\/fy_v5\.js\?v=[^"'\s>]+/g, 'js/fy_v5.js?v=' + VER);
  if (t.indexOf('fy_v5.js') === -1 && t.indexOf('</body>') !== -1) {
    t = t.replace('</body>', HOOK + '</body>');
  }
  return t;
}

async function indexResponse(inject){
  const r = await fetch(new URL('index.html', self.registration.scope), {cache:'no-store'});
  const buf = await r.arrayBuffer();
  let t;
  try { t = new TextDecoder('utf-8', {fatal:false}).decode(buf); }
  catch(e){ t = await new Response(buf).text(); }
  if (inject) t = bumpHooks(t);
  const h = new Headers(r.headers);
  h.set('Content-Type', 'text/html; charset=utf-8');
  h.set('Cache-Control', 'no-store');
  h.delete('Content-Length');
  return new Response(t, {status:r.status, statusText:r.statusText, headers:h});
}

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(C)
      .then(c => c.addAll(['manifest.webmanifest', 'icon-192.png', 'icon-512.png']).catch(()=>{}))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.search.includes('auth_code')) return;
  if (isClassic(u)) {
    e.respondWith(indexResponse(false).catch(() => caches.match('./')));
    return;
  }
  if (isIndex(u) || (e.request.mode === 'navigate' && !/\/(classic|sw\.js)/.test(u.pathname))) {
    e.respondWith(indexResponse(true).catch(() => caches.match('./')));
    return;
  }
  if (isFyV5(u)) {
    e.respondWith((async () => {
      const fresh = new URL(u.pathname + '?v=' + VER, self.registration.scope);
      try {
        const r = await fetch(fresh, {cache:'no-store'});
        if (r.ok) {
          const c = await caches.open(C);
          await c.put(u.pathname, r.clone());
        }
        return r;
      } catch (err) {
        const hit = await caches.match(u.pathname);
        if (hit) return hit;
        throw err;
      }
    })());
    return;
  }
  if (/\/data\/[^/]+\.json$/i.test(u.pathname)) {
    e.respondWith((async () => {
      try {
        const r = await fetch(e.request, {cache:'no-store'});
        if (r.ok) {
          const c = await caches.open(C);
          await c.put(u.pathname, r.clone());
        }
        return r;
      } catch (err) {
        const hit = await caches.match(u.pathname);
        if (hit) return hit;
        throw err;
      }
    })());
    return;
  }
  /* other same-origin assets: network first, no HTTP cache for css/js */
  const noStore = /\.(css|js)$/i.test(u.pathname);
  e.respondWith(fetch(e.request, noStore ? {cache:'no-store'} : undefined).then(r => {
    if (r.ok) { const cp = r.clone(); caches.open(C).then(c => c.put(u.pathname.endsWith('/') ? './' : e.request, cp)); }
    return r;
  }).catch(() => caches.match(u.pathname.endsWith('/') || u.pathname.endsWith('index.html') ? './' : e.request)));
});
