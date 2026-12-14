// Service worker: deixa o app e o conteúdo disponíveis offline.
// IMPORTANTE: ao mudar qualquer arquivo do app (html/css/js), aumente VERSAO.
const VERSAO = 'estudos-v13';

const SHELL = [
  './',
  'index.html',
  'css/app.css',
  'js/app.js',
  'js/db.js',
  'js/srs.js',
  'js/util.js',
  'js/content.js',
  'js/quiz.js',
  'js/cards.js',
  'js/stats.js',
  'js/calendar.js',
  'js/biblioteca.js',
  'js/ferramentas.js',
  'js/protegido.js',
  'js/duvidas.js',
  'js/sync.js',
  'js/colegas.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-180.png',
  'icons/icon-maskable-512.png',
  'conteudo/manifest.json',
  'conteudo/relatorios.json',
  'conteudo/duvidas.json',
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSAO);
    await c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })));
    try {
      const m = await (await fetch('conteudo/manifest.json', { cache: 'no-cache' })).json();
      const arqs = (m.pacotes || []).map(x => 'conteudo/' + (typeof x === 'string' ? x : x.arquivo));
      await Promise.all(arqs.map(a => c.add(new Request(a, { cache: 'reload' })).catch(() => null)));
    } catch { /* conteúdo será guardado no primeiro uso */ }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSAO) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => { if (e.data === 'pular') self.skipWaiting(); });

function comTempo(p, ms) {
  return new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('timeout')), ms); p.then(v => { clearTimeout(t); res(v); }, err => { clearTimeout(t); rej(err); }); });
}

// Conteúdo (JSON e imagens): rede primeiro (para pegar novidades), cache se offline.
async function redePrimeiro(req) {
  const c = await caches.open(VERSAO);
  try {
    const r = await comTempo(fetch(req), 5000);
    if (r.ok) c.put(req, r.clone());
    return r;
  } catch {
    const m = await c.match(req, { ignoreSearch: true });
    return m || new Response(JSON.stringify({ erro: 'offline' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
  }
}

// App: responde do cache na hora e atualiza em segundo plano.
async function cachePrimeiro(e) {
  const req = e.request;
  const c = await caches.open(VERSAO);
  const m = await c.match(req, { ignoreSearch: true });
  const rede = fetch(req).then(r => { if (r.ok && r.type === 'basic') c.put(req, r.clone()); return r; }).catch(() => null);
  if (m) { e.waitUntil(rede); return m; }
  const r = await rede;
  if (r) return r;
  if (req.mode === 'navigate') return (await c.match('index.html')) || (await c.match('./'));
  return new Response('', { status: 504 });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.endsWith('.bin')) return; // pacote protegido: fica no IndexedDB, não no cache
  e.respondWith(url.pathname.includes('/conteudo/') ? redePrimeiro(req) : cachePrimeiro(e));
});
