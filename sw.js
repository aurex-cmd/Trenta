/* Trenta: si apre subito con la copia salvata e controlla gli aggiornamenti in sottofondo.
   Le foto restano salvate sul telefono e si riscaricano solo quando cambiano (il ?v= nell'indirizzo cambia). */
const SHELL = 'trenta-shell-v43';
const MEDIA = 'trenta-media';
const CORE = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== SHELL && k !== MEDIA).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function notify(){
  await (await caches.open(SHELL)).put('update-flag', new Response('1'));
  (await self.clients.matchAll({type:'window'})).forEach(c => c.postMessage({type:'trenta-updated'}));
}
/* la pagina chiede se nel frattempo è arrivato un aggiornamento */
self.addEventListener('message', e => {
  if (!e.data || e.data.type !== 'trenta-hello') return;
  e.waitUntil(caches.open(SHELL).then(async c => { if (await c.match('update-flag')) e.source.postMessage({type:'trenta-updated'}); }));
});

/* pagina: subito dalla memoria, poi controllo in sottofondo */
async function page(req, event){
  const cache = await caches.open(SHELL);
  await cache.delete('update-flag');
  const cached = await cache.match('index.html');
  const oldText = cached ? cached.clone().text() : Promise.resolve(null);
  const update = fetch(req.url, {cache:'no-cache', credentials:'same-origin'}).then(async r => {
    if (!r.ok) return r;
    const fresh = await r.clone().text();
    const old = await oldText;
    await cache.put('index.html', r.clone());
    if (old !== null && old !== fresh) notify();
    return r;
  }).catch(() => null);
  if (cached) { event.waitUntil(update); return cached; }
  return (await update) || new Response('Offline', {status:503});
}

/* foto, icone e font: dalla memoria; se è una foto nuova, tolgo le versioni vecchie della stessa foto */
async function media(req){
  const cache = await caches.open(MEDIA);
  const hit = await cache.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok || r.type === 'opaque') {
    await cache.put(req, r.clone());
    const u = new URL(req.url);
    if (u.pathname.includes('/studio/')) {
      (await cache.keys()).forEach(k => { const ku = new URL(k.url); if (ku.pathname === u.pathname && ku.search !== u.search) cache.delete(k); });
    }
  }
  return r;
}

self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  if (req.mode === 'navigate') { e.respondWith(page(req, e)); return; }
  const u = new URL(req.url);
  if (u.origin === location.origin && (u.pathname.endsWith('sw.js'))) return;
  if (u.origin === location.origin && !/\/(studio|icons)\/|manifest\.webmanifest$/.test(u.pathname)) {
    e.respondWith(caches.match(req).then(h => h || fetch(req)));
    return;
  }
  e.respondWith(media(req).catch(() => caches.match(req)));
});
