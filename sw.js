const C='af-wave14g-v2';
const SHELL=[
  './',
  './index.html',
  './ask.html',
  './all-apps.html',
  './my-apps.html',
  './get-app.html',
  './app.css',
  './app.js',
  './af-fix.css?v=14g2',
  './af-alt-index.js?v=14g2',
  './af-fix.js?v=14g2',
  './manifest.webmanifest'
];

self.addEventListener('install',e=>{
  self.skipWaiting();
  e.waitUntil(caches.open(C).then(c=>c.addAll(SHELL)));
});

self.addEventListener('activate',e=>{
  e.waitUntil(
    caches.keys()
      .then(keys=>Promise.all(keys.filter(n=>n.startsWith('af-')&&n!==C).map(n=>caches.delete(n))))
      .then(()=>self.clients.claim())
  );
});

/* Network first for everything, so today's scan always wins. The saved copy is only for offline. */
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||e.request.url.includes('/apk/'))return;
  const u=new URL(e.request.url);
  const same=u.origin===self.location.origin;
  const isData=same&&/\/data\/[^/]+\.json$/i.test(u.pathname);
  const fresh=isData||(same&&(e.request.mode==='navigate'||/\.html$/i.test(u.pathname)));
  const key=isData?u.origin+u.pathname:e.request;
  e.respondWith(
    (fresh?fetch(e.request,{cache:'no-cache'}):fetch(e.request)).then(r=>{
      if(r&&r.ok){
        const copy=r.clone();
        e.waitUntil(caches.open(C).then(c=>c.put(key,copy)));
      }
      return r;
    }).catch(()=>caches.match(key,{ignoreSearch:true}).then(m=>m||Response.error()))
  );
});
