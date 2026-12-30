const C='af-wave15-v3';
const SHELL=[
  './',
  './index.html',
  './ask.html',
  './all-apps.html',
  './my-apps.html',
  './get-app.html',
  './free-apps.html',
  './app.css',
  './app.js',
  './af-fix.css?v=15c',
  './af-alt-index.js?v=15c',
  './af-fix.js?v=15c',
  './af-swaps.json',
  './app-version.json',
  './manifest.webmanifest'
];

function isValidData(pathname,text){
  if(!text||!text.trim())return false;
  let d;
  try{d=JSON.parse(text);}catch(_){return false;}
  if(!d||typeof d!=='object')return false;
  if(/\/data\/board\.json$/i.test(pathname)){
    return !Array.isArray(d)&&typeof d.day==='string'&&/^\d{4}-\d\d-\d\d$/.test(d.day)&&Array.isArray(d.items)&&d.items.length>0&&Array.isArray(d.top);
  }
  if(/\/data\/my_apps\.json$/i.test(pathname)){
    return !Array.isArray(d)&&Array.isArray(d.apps)&&d.apps.length>0;
  }
  if(/\/data\/ask_index\.json$/i.test(pathname)){
    return !Array.isArray(d)&&Array.isArray(d.cards)&&Array.isArray(d.facts)&&(d.cards.length>0||d.facts.length>0);
  }
  if(/\/data\/site\.json$/i.test(pathname)){
    return !Array.isArray(d)&&typeof d.title==='string'&&d.tabs&&typeof d.tabs==='object'&&!Array.isArray(d.tabs)&&Array.isArray(d.columns);
  }
  if(/\/data\/health\.json$/i.test(pathname)){
    return !Array.isArray(d)&&typeof d.verdict==='string'&&d.verdict.length>0;
  }
  if(/\/data\/dash_feed\.json$/i.test(pathname)){
    return !Array.isArray(d)&&Array.isArray(d.run_log);
  }
  if(/\/data\/strategy\.json$/i.test(pathname)){
    return !Array.isArray(d)&&d.picks&&typeof d.picks==='object';
  }
  if(/\/af-swaps\.json$/i.test(pathname)){
    return !Array.isArray(d)&&typeof d.checked==='string'&&Array.isArray(d.items)&&d.items.length>0&&d.items[0]&&typeof d.items[0].p==='string';
  }
  if(/\/app-version\.json$/i.test(pathname)){
    return !Array.isArray(d)&&((d.apps&&typeof d.apps==='object'&&!Array.isArray(d.apps)&&Object.keys(d.apps).length>0)||typeof d.version==='string');
  }
  return true;
}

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

/* Network first for everything, so today's scan always wins.
   Validate JSON completeness before overwriting cached data so cut-off or corrupt downloads never replace a good copy. */
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||e.request.url.includes('/apk/'))return;
  const u=new URL(e.request.url);
  const same=u.origin===self.location.origin;
  const isData=same&&/\/(data\/[^/]+|af-swaps|app-version)\.json$/i.test(u.pathname);
  const fresh=isData||(same&&(e.request.mode==='navigate'||/\.html$/i.test(u.pathname)));
  const key=isData?u.origin+u.pathname:e.request;
  e.respondWith(
    (fresh?fetch(e.request,{cache:'no-cache'}):fetch(e.request)).then(r=>{
      if(r&&r.ok){
        if(isData){
          const copy=r.clone();
          e.waitUntil(
            copy.text().then(txt=>{
              if(!isValidData(u.pathname,txt))return;
              return caches.open(C).then(c=>c.put(key,new Response(txt,{status:200,headers:{'Content-Type':'application/json'}})));
            }).catch(()=>{})
          );
        }else{
          const copy=r.clone();
          e.waitUntil(caches.open(C).then(c=>c.put(key,copy)).catch(()=>{}));
        }
      }
      return r;
    }).catch(()=>caches.match(key,{ignoreSearch:true}).then(m=>{
      if(!m)return Response.error();
      if(!isData)return m;
      const h=new Headers(m.headers);h.set('x-af-saved','1');
      return new Response(m.body,{status:200,headers:h});
    }))
  );
});
