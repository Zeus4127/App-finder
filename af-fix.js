/* App Finder phone fix + Sector 4 Pro-Business Upgrades (af-fix.js)
   Preserves the locked bright-blue look & keeps private apps permanently excluded.
   Adds:
     1. 1-row horizontal-snap "No-Trap" filter chips (Free / Offline / No-Subscription / Open-Source)
     2. Zero-LLM "< 50ms" "Alternative To" comparison cards backed strictly by data/board.json
     3. 2-3 app side-by-side Compare <dialog> + floating bottom tray
     4. Offline IndexedDB Shortlist ("My Switch List") + 1-click CSV export */
(function () {
  var MOVE = { mine: 1, ask: 1, items: 1 };
  var home = null;
  function place() {
    var strip = document.getElementById('strip'), main = document.getElementById('main');
    if (!strip || !main) return;
    if (!home) home = strip.nextSibling;
    var page = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] || document.documentElement.getAttribute('data-view') || '';
    var other = !!MOVE[page];
    document.documentElement.setAttribute('data-afpage', other ? 'other' : 'top');
    var bar = document.getElementById('bar');
    if (other) { main.parentNode.insertBefore(strip, main.nextSibling); if (bar) main.parentNode.insertBefore(bar, strip.nextSibling); }
    else { main.parentNode.insertBefore(strip, home); if (bar) main.parentNode.insertBefore(bar, strip.nextSibling); }
  }
  function dock() {
    var g = document.getElementById('getapp'), phone = window.matchMedia('(max-width:940px)').matches;
    var t = document.querySelector(phone && window.innerWidth > 700 ? '.tabs' : 'header.top .tools');
    if (!g || !t || g.parentNode === t) return;
    g.removeAttribute('style');
    if (phone) t.appendChild(g); else t.insertBefore(g, t.firstChild);
  }
  window.addEventListener('hashchange', place);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', dock); else dock();
  window.addEventListener('resize', dock);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', place); else place();
})();
(function () {
  var q = new URLSearchParams(location.search).get('q');
  if (!q) return;
  var tries = 0;
  (function go() {
    var s = document.getElementById('search'), rows = document.querySelector('main table tbody tr');
    if (!s || !rows) { if (++tries !== 60) setTimeout(go, 100); return; }
    s.value = q;
    s.dispatchEvent(new Event('input', { bubbles: true }));
    s.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    s.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
    var h = document.querySelector('.top'); if (h) h.classList.add('finding');
  })();
})();
(function () {
  var T = { '#/mine': 'My apps', '#/ask': 'Ask', '#/items': 'All apps' }, V = { mine: '#/mine', ask: '#/ask', items: '#/items' };
  function name() {
    var n = T[location.hash || V[document.documentElement.dataset.view]], w = n ? n + ' | App Finder' : 'App Finder';
    if (document.title !== w) document.title = w;
  }
  new MutationObserver(name).observe(document.querySelector('title'), { childList: true });
  window.addEventListener('hashchange', name); name();
})();

/* ---- Sector 4 Pro-Business Discovery Layer ---- */
(function () {
  'use strict';

  var DB_NAME = 'af_switchlist_v1';
  var DB_VER = 2;
  var STORE_SL = 'shortlist';
  var STORE_PIPE = 'build_pipeline';
  var LS_SL = 'af_switchlist_ls_v1';
  var LS_PIPE = 'af_build_pipeline_ls_v1';
  var LS_CMP = 'af_compare_ids_v1';

  var OFFLINE_RE = /\b(offline|no wifi|no internet|sudoku|solitaire|chess|mahjong|minesweeper|puzzle|calculator|compass|weather|notes?|scanner|pdf|timer|clock|converter|translator)\b/i;
  var OSS_RE = /\b(open.?source|foss|github|firefox|signal|vlc|obsidian|joplin|keepass|bitwarden|anki|organic maps|osmand|syncthing|proton|brave|thunderbird|kodi|jellyfin|nextcloud|stellarium|wireguard|tailscale|mullvad|tuta|libre|wikipedia|duckduckgo|element|mastodon|bluesky)\b/i;
  var AD_TRAP_RE = /too many ads|\bads\b|advert/i;
  var SUB_TRAP_RE = /paywall|subscription|expensive|money|billing/i;
  var BUG_TRAP_RE = /crash|bug|freeze|glitch|broken|won't load|save/i;
  var EASY_BUILD_RE = /\b(sudoku|solitaire|minesweeper|word|puzzle|block|number|quiz|trivia|2048|mahjong|calculator|timer|clock|alarm|habit|notes?|todo|list|checklist|tracker|counter|converter|scanner|pdf|compass|flash|weather|budget|expense|fasting|sleep|white noise|sound|water|step|journal|diary|recipe|qr|barcode)\b/i;
  var HEAVY_BUILD_RE = /\b(social|dating|messenger|chat|stream|banking|crypto|broker|rideshare|uber|delivery|multiplayer|mmorpg|battle royale|open world|3d|fps|shooter|clash|survival|kingdom|empire|asylum|commander|casino|slots|poker|live tv|video call|vpn|navigation|maps)\b/i;

  var ALT_PRESETS = [
    { label: 'CamScanner / Adobe Scan', keys: ['pdf', 'scan', 'scanner', 'document'], genre: 'Utilities', trap: 'Paywall / subscription' },
    { label: 'Picsart / Photoshop', keys: ['photo', 'editor', 'camera', 'collage'], genre: 'Photo & Video', trap: 'Paywall / subscription' },
    { label: 'CapCut / Splice', keys: ['video', 'editor', 'movie', 'clip'], genre: 'Photo & Video', trap: 'Paywall / subscription' },
    { label: 'MyFitnessPal', keys: ['calorie', 'food', 'diet', 'nutrition', 'health'], genre: 'Health & Fitness', trap: 'Paywall / subscription' },
    { label: 'Zero Fasting', keys: ['fast', 'health', 'fitness', 'tracker'], genre: 'Health & Fitness', trap: 'Paywall / subscription' },
    { label: 'BetterSleep / Calm', keys: ['sleep', 'noise', 'relax', 'meditat', 'sound'], genre: 'Health & Fitness', trap: 'Paywall / subscription' },
    { label: 'Budget / YNAB', keys: ['budget', 'money', 'expense', 'finance', 'spend'], genre: 'Finance', trap: 'Paywall / subscription' },
    { label: 'Sudoku.com', keys: ['sudoku', 'number', 'logic'], genre: 'Games', trap: 'Too many ads' },
    { label: 'Solitaire (ad-heavy)', keys: ['solitaire', 'card', 'klondike'], genre: 'Games', trap: 'Too many ads' },
    { label: 'Offline Games', keys: ['offline', 'chess', 'puzzle', 'board'], genre: 'Games', trap: 'Too many ads' }
  ];

  var BOARD = null;
  var HEALTH = null;
  var APPS = [];
  var BY_ID = {};
  var BY_TITLE = {};
  var PRIVATE_APP_RE = new RegExp('\\b(' + ['no', '[\\s_\\-\\u2010-\\u2015]*', 'net'].join('') + '|' + ['ry', 'an', "(?:['\\u2018\\u2019\\u201A\\u201B\\u02BC\\u2032`]?s)?", '[\\s_\\-\\u2010-\\u2015]*', 'vi', 'be'].join('') + '|' + ['ba', 'ck', '[\\s_\\-\\u2010-\\u2015]*', 'ro', 'ads'].join('') + ')\\b', 'i');
  var ACTIVE_CHIPS = new Set();
  var QUICK_Q = '';
  var ALT_Q = '';
  var CMP_IDS = [];
  var SHORTLIST = {};
  var PIPELINE = {};
  var DLG_TAB = 'compare';
  var RADAR_OPEN = true;
  var RADAR_FILTER = 'all';
  var RADAR_SORT = 'opp';
  var RADAR_LIMIT = 6;
  var dbPromise = null;

  try { CMP_IDS = JSON.parse(localStorage.getItem(LS_CMP) || '[]') || []; } catch (e) { CMP_IDS = []; }
  try { SHORTLIST = JSON.parse(localStorage.getItem(LS_SL) || '{}') || {}; } catch (e) { SHORTLIST = {}; }
  try { PIPELINE = JSON.parse(localStorage.getItem(LS_PIPE) || '{}') || {}; } catch (e) { PIPELINE = {}; }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function norm(s) {
    return String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }
  function normPrivateText(s) {
    var str = String(s == null ? '' : s);
    if (typeof str.normalize === 'function') str = str.normalize('NFKC');
    return str
      .replace(/[\u2018\u2019\u201A\u201B\u02BC\u2032'`]/g, '')
      .replace(/[\u2010-\u2015\u2212_\-./]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function isPrivateText(s) {
    if (!s) return false;
    var raw = String(s);
    return PRIVATE_APP_RE.test(raw) || PRIVATE_APP_RE.test(normPrivateText(raw));
  }
  function isPrivateApp(item) {
    if (!item) return false;
    var hay = [item.id || '', item.name || '', item.title || '', item.icon || '', item.what || '', item.apk_url || '', item.play_url || ''].join(' ');
    return isPrivateText(hay);
  }
  function dedupeApps(rawItems) {
    var seen = {};
    var out = [];
    (rawItems || []).forEach(function (a) {
      if (!a || a.niche || !a.id || !a.title) return;
      var nt = norm(a.title);
      if (!nt) { out.push(a); return; }
      var key = nt;
      var prev = seen[key];
      if (!prev) {
        seen[key] = { idx: out.length, app: a };
        out.push(a);
      } else {
        var curAu = /\/au\//i.test(String(a.url || '')) ? 1 : 0;
        var prevAu = /\/au\//i.test(String(prev.app.url || '')) ? 1 : 0;
        var curScore = Number(a.score) || 0;
        var prevScore = Number(prev.app.score) || 0;
        if (curAu > prevAu || (curAu === prevAu && curScore > prevScore)) {
          out[prev.idx] = a;
          seen[key].app = a;
        }
      }
    });
    return out;
  }
  function scanHealthBadge() {
    var parts = [];
    var builtRaw = (BOARD && (BOARD.built_at || BOARD.day)) || '';
    var ms = Date.parse(String(builtRaw).replace(' ', 'T'));
    if (!isNaN(ms)) {
      var ageH = (Date.now() - ms) / 36e5;
      if (ageH > 24) {
        parts.push('<span class="afp-badge warn">Stale scan (' + Math.floor(ageH / 24) + 'd old)</span>');
      }
    }
    if (HEALTH && (String(HEALTH.verdict || '').toUpperCase() === 'WARN' || HEALTH.history_gap)) {
      parts.push('<span class="afp-badge warn" title="Upstream daily health check reported a warning or history gap">Scan health: ' + esc(HEALTH.verdict || 'WARN') + (HEALTH.history_gap ? ' · history gap' : '') + '</span>');
    }
    return parts.join('');
  }
  /* Defensive runtime shield: ensure banned private apps never render if daily engine overwrites my_apps.json */
  if (typeof window.fetch === 'function' && !window.__afPrivateShield) {
    window.__afPrivateShield = true;
    var origFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      return origFetch(input, init).then(function (resp) {
        if (!/my_apps\.json(\?|$)/i.test(url) || !resp || !resp.ok) return resp;
        return resp.clone().json().then(function (j) {
          if (j && Array.isArray(j.apps)) {
            j.apps = j.apps.filter(function (a) { return !isPrivateApp(a); });
            if (j.summary && typeof j.summary === 'object') {
              j.summary.apps = j.apps.length;
              j.summary.store_apps = j.apps.filter(function (a) { return a && a.group === 'app'; }).length;
              if (isPrivateText(j.summary.best || '')) {
                var ranked = j.apps.filter(function (a) { return a && typeof a.outlook === 'number'; }).sort(function (a, b) { return b.outlook - a.outlook; });
                j.summary.best = ranked.length ? (ranked[0].name || ranked[0].title || '') : '';
              }
            }
          } else if (Array.isArray(j)) {
            j = j.filter(function (a) { return !isPrivateApp(a); });
          }
          return new Response(JSON.stringify(j), { status: resp.status, statusText: resp.statusText, headers: { 'Content-Type': 'application/json' } });
        }).catch(function () { return resp; });
      });
    };
  }
  function elementText(el) {
    if (!el) return '';
    if (typeof document.createTreeWalker === 'function' && typeof NodeFilter !== 'undefined') {
      var parts = [];
      var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
      var node;
      while ((node = walker.nextNode())) {
        if (node.nodeValue && node.nodeValue.trim()) parts.push(node.nodeValue);
      }
      return parts.join(' ');
    }
    return el.innerText || el.textContent || '';
  }
  function scrubPrivateAppsDOM() {
    var roots = [
      document.getElementById('main'),
      document.getElementById('strip'),
      document.getElementById('sub'),
      document.getElementById('hero')
    ].filter(Boolean);
    if (!roots.length) return;
    roots.forEach(function (root) {
      var nodes = root.querySelectorAll('article, .app, .card, .mine-card, .mcard, .mine-item, .stat, .kpi, .tile, li, tr');
      [].forEach.call(nodes, function (el) {
        if (!el || !el.parentNode) return;
        if (el.id === 'afpNoTrap' || el.id === 'afpRadar' || el.id === 'afpAltBox') return;
        if (el.querySelector && el.querySelector('#afpNoTrap, #afpRadar, #afpAltBox')) return;
        var txt = elementText(el) + ' ' + [].map.call(el.querySelectorAll('img[src], a[href]'), function (n) {
          return (n.getAttribute('src') || '') + ' ' + (n.getAttribute('href') || '');
        }).join(' ');
        if (isPrivateText(txt)) el.remove();
      });
      var leaves = root.querySelectorAll('b, strong, span, p, dd, h1, h2, h3, h4, a');
      [].forEach.call(leaves, function (el) {
        if (!el || !el.parentNode || el.children.length > 0) return;
        if (el.closest && el.closest('#afpNoTrap, #afpRadar, #afpAltBox')) return;
        if (isPrivateText(el.textContent || '') || isPrivateText(el.getAttribute('href') || '')) {
          el.textContent = '';
        }
      });
    });
  }
  var GENRE_MAP = {
    'juegos': 'Games',
    'herramientas': 'Tools',
    'productividad': 'Productivity',
    'musica y audio': 'Music & Audio',
    'fotografia': 'Photography',
    'salud y bienestar': 'Health & Fitness',
    'entretenimiento': 'Entertainment',
    'estilo de vida': 'Lifestyle',
    'finanzas': 'Finance',
    'educacion': 'Education',
    'utilidades': 'Utilities',
    'compras': 'Shopping',
    'viajes y guias': 'Travel & Local',
    'accion': 'Action',
    'aventura': 'Adventure',
    'rompecabezas': 'Puzzle',
    'estrategia': 'Strategy',
    'simulacion': 'Simulation',
    'carreras': 'Racing',
    'deportes': 'Sports',
    'cartas': 'Card',
    'mesa': 'Board',
    'sociales': 'Social',
    'comunicacion': 'Communication',
    'noticias y revistas': 'News & Magazines',
    'libros y obras de consulta': 'Books & Reference',
    'comida y bebida': 'Food & Drink',
    'mapas y navegacion': 'Maps & Navigation',
    'reproductores y editores de video': 'Video Players & Editors'
  };
  function cleanGenre(g) {
    var raw = String(g || '').trim();
    if (!raw) return '';
    var key = raw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    return GENRE_MAP[key] || raw;
  }
  function formatCategory(a) {
    var g = cleanGenre(a && a.genre);
    var k = String((a && a.kind) || 'app').toLowerCase();
    if (!g) return k === 'game' ? 'Games' : 'App';
    if (k === 'game') {
      if (/^games?$/i.test(g)) return 'Games';
      if (/game/i.test(g)) return g;
      return g + ' (Game)';
    }
    return g;
  }
  function currentPage() {
    var h = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0];
    return h || document.documentElement.getAttribute('data-view') || 'tonight';
  }
  function toast(msg) {
    var el = document.getElementById('afpToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'afpToast';
      el.className = 'afp-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.hidden = true; }, 2200);
  }

  /* ---- IndexedDB Shortlist & Build Pipeline Persistence ---- */
  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve) {
      if (!window.indexedDB) { resolve(null); return; }
      try {
        var req = indexedDB.open(DB_NAME, DB_VER);
        req.onupgradeneeded = function (ev) {
          var db = ev.target.result;
          if (!db.objectStoreNames.contains(STORE_SL)) db.createObjectStore(STORE_SL, { keyPath: 'id' });
          if (!db.objectStoreNames.contains(STORE_PIPE)) db.createObjectStore(STORE_PIPE, { keyPath: 'id' });
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { resolve(null); };
      } catch (e) { resolve(null); }
    });
    return dbPromise;
  }
  function saveState() {
    try {
      localStorage.setItem(LS_CMP, JSON.stringify(CMP_IDS));
      localStorage.setItem(LS_SL, JSON.stringify(SHORTLIST));
      localStorage.setItem(LS_PIPE, JSON.stringify(PIPELINE));
    } catch (e) {}
    openDB().then(function (db) {
      if (!db) return;
      try {
        var stores = [STORE_SL];
        if (db.objectStoreNames.contains(STORE_PIPE)) stores.push(STORE_PIPE);
        var tx = db.transaction(stores, 'readwrite');
        var st = tx.objectStore(STORE_SL);
        st.clear();
        Object.keys(SHORTLIST).forEach(function (id) { st.put(SHORTLIST[id]); });
        if (stores.indexOf(STORE_PIPE) >= 0) {
          var stP = tx.objectStore(STORE_PIPE);
          stP.clear();
          Object.keys(PIPELINE).forEach(function (id) { stP.put(PIPELINE[id]); });
        }
      } catch (e) {}
    });
  }
  function loadIDB() {
    return openDB().then(function (db) {
      if (!db) return;
      return new Promise(function (resolve) {
        try {
          var stores = [STORE_SL];
          if (db.objectStoreNames.contains(STORE_PIPE)) stores.push(STORE_PIPE);
          var tx = db.transaction(stores, 'readonly');
          var req = tx.objectStore(STORE_SL).getAll();
          req.onsuccess = function () {
            (req.result || []).forEach(function (r) {
              if (r && r.id && !SHORTLIST[r.id]) SHORTLIST[r.id] = r;
            });
          };
          if (stores.indexOf(STORE_PIPE) >= 0) {
            var reqP = tx.objectStore(STORE_PIPE).getAll();
            reqP.onsuccess = function () {
              (reqP.result || []).forEach(function (r) {
                if (r && r.id && !PIPELINE[r.id]) PIPELINE[r.id] = r;
              });
            };
          }
          tx.oncomplete = function () { resolve(); };
          tx.onerror = function () { resolve(); };
        } catch (e) { resolve(); }
      });
    });
  }

  /* ---- Honest Signal Classifiers ---- */
  function appText(a) {
    return [a.title || '', a.genre || '', a.top_complaint || '', (a.reasons || []).join(' ')].join(' ');
  }
  function isFreeClean(a) {
    var c = String(a.top_complaint || '');
    return !AD_TRAP_RE.test(c);
  }
  function isNoSub(a) {
    var c = String(a.top_complaint || '');
    return !SUB_TRAP_RE.test(c);
  }
  function isOffline(a) {
    return OFFLINE_RE.test(appText(a));
  }
  function isOpenSource(a) {
    return OSS_RE.test(appText(a));
  }
  function matchChips(a) {
    if (ACTIVE_CHIPS.has('free') && !isFreeClean(a)) return false;
    if (ACTIVE_CHIPS.has('offline') && !isOffline(a)) return false;
    if (ACTIVE_CHIPS.has('nosub') && !isNoSub(a)) return false;
    if (ACTIVE_CHIPS.has('oss') && !isOpenSource(a)) return false;
    return true;
  }
  function highlight(text, q) {
    var s = esc(text);
    if (!q) return s;
    var safeQ = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return s.replace(new RegExp('(' + safeQ + ')', 'ig'), '<mark>$1</mark>');
  }

  /* ---- App Card Renderer ---- */
  function renderAppCard(a, q, reasonTag) {
    var inCmp = CMP_IDS.indexOf(a.id) >= 0;
    var inSl = !!SHORTLIST[a.id];
    var badges = [];
    if (isNoSub(a)) badges.push('<span class="afp-badge ok">No sub complaints</span>');
    else badges.push('<span class="afp-badge bad">Paywall complaints</span>');
    if (isFreeClean(a)) badges.push('<span class="afp-badge ok">No ad spam</span>');
    else badges.push('<span class="afp-badge warn">Ad complaints</span>');
    if (isOffline(a)) badges.push('<span class="afp-badge">Offline-ready</span>');
    if (isOpenSource(a)) badges.push('<span class="afp-badge ok">Open-source</span>');
    if (reasonTag) badges.push('<span class="afp-badge">' + esc(reasonTag) + '</span>');

    var why = (a.reasons && a.reasons.length) ? a.reasons.slice(0, 2).join(' · ') : (a.genre || a.kind || 'Verified AU listing');
    var storeLink = a.url && /^https?:\/\//.test(a.url)
      ? '<a class="afp-btn cta" href="' + esc(a.url) + '" target="_blank" rel="noopener">Store</a>'
      : '';

    return '<article class="afp-card">' +
      '<div class="afp-card-hd">' +
        '<h4 class="afp-title">' + highlight(a.title, q) + '</h4>' +
        '<span class="afp-score" title="App Finder score">' + esc(a.score != null ? a.score : '-') + '</span>' +
      '</div>' +
      '<div class="afp-badges">' + badges.slice(0, 4).join('') + '</div>' +
      '<div class="afp-meta">' + highlight(why, q) + (a.genre ? ' · ' + esc(a.genre) : '') + (a.released ? ' · ' + esc(a.released) : '') + '</div>' +
      '<div class="afp-card-acts">' +
        '<button type="button" class="afp-btn" data-afp-cmp="' + esc(a.id) + '" aria-pressed="' + (inCmp ? 'true' : 'false') + '">' + (inCmp ? '\u2713 Comparing' : '+ Compare') + '</button>' +
        '<button type="button" class="afp-btn" data-afp-sl="' + esc(a.id) + '" aria-pressed="' + (inSl ? 'true' : 'false') + '">' + (inSl ? '\u2605 Saved' : '\u2606 Save') + '</button>' +
        storeLink +
      '</div></article>';
  }

  /* ---- 1. "No-Trap" Filter Strip ---- */
  function ensureNoTrapBar() {
    var main = document.getElementById('main');
    if (!main || !BOARD) return;
    var pg = currentPage();
    var existing = document.getElementById('afpNoTrap');
    var showHere = (pg === 'tonight' || pg === 'items' || pg === '' || pg === 'top');
    if (!showHere) { if (existing) existing.hidden = true; return; }
    if (!existing) {
      existing = document.createElement('section');
      existing.id = 'afpNoTrap';
      existing.className = 'afp-wrap';
      existing.setAttribute('aria-label', 'No-Trap app filters');
      main.parentNode.insertBefore(existing, main);
    }
    existing.hidden = false;

    var cntFree = APPS.filter(isFreeClean).length;
    var cntOff = APPS.filter(isOffline).length;
    var cntNoSub = APPS.filter(isNoSub).length;
    var cntOss = APPS.filter(isOpenSource).length;

    var qLow = QUICK_Q.trim().toLowerCase();
    var filtered = APPS.filter(function (a) {
      if (!matchChips(a)) return false;
      if (qLow && appText(a).toLowerCase().indexOf(qLow) < 0) return false;
      return true;
    }).sort(function (a, b) { return (b.score || 0) - (a.score || 0); });

    var hasFilter = ACTIVE_CHIPS.size > 0 || qLow.length > 0;
    var chips = [
      ['free', 'Free (No Ad Traps)', cntFree],
      ['offline', 'Offline', cntOff],
      ['nosub', 'No-Subscription', cntNoSub],
      ['oss', 'Open-Source', cntOss]
    ];

    existing.innerHTML =
      '<div class="afp-top">' +
        '<div class="afp-kicker"><span>No-Trap Filters</span>' +
          '<span class="afp-scan">Last daily AU scan: ' + esc(BOARD.day || 'today') + '</span>' +
          scanHealthBadge() +
        '</div>' +
        '<span class="afp-count">Showing ' + filtered.length.toLocaleString('en-AU') + ' of ' + APPS.length.toLocaleString('en-AU') + ' verified AU apps</span>' +
      '</div>' +
      '<div class="afp-chiprow" role="group" aria-label="No-Trap honest filter chips">' +
        chips.map(function (c) {
          var on = ACTIVE_CHIPS.has(c[0]);
          return '<button type="button" class="afp-chip" data-afp-chip="' + c[0] + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
            esc(c[1]) + ' <small>' + c[2].toLocaleString('en-AU') + '</small></button>';
        }).join('') +
        '<input type="search" id="afpQuickIn" class="afp-quick-search" value="' + esc(QUICK_Q) + '" placeholder="Filter results (e.g. pdf, weather)..." aria-label="Filter verified AU apps">' +
        (hasFilter ? '<button type="button" class="afp-chip afp-chip-clear" data-afp-clear="1">Clear all filters</button>' : '') +
      '</div>' +
      (hasFilter
        ? (filtered.length
            ? '<div class="afp-grid">' + filtered.slice(0, 12).map(function (a) { return renderAppCard(a, QUICK_Q.trim(), a.badge); }).join('') + '</div>'
            : '<p class="afp-meta" style="margin:10px 0 0">No verified apps match that combination. Try clearing one filter.</p>')
        : '');

    var qEl = existing.querySelector('#afpQuickIn');
    if (qEl) {
      qEl.oninput = function () {
        var pos = qEl.selectionStart;
        QUICK_Q = qEl.value;
        clearTimeout(ensureNoTrapBar._t);
        ensureNoTrapBar._t = setTimeout(function () {
          ensureNoTrapBar();
          var again = document.getElementById('afpQuickIn');
          if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (e) {} }
        }, 28);
      };
    }
  }

  /* ---- 2. Zero-LLM "Alternative To" Comparison Cards ---- */
  function findAlternatives(query) {
    var q = norm(query);
    if (!q) return { preset: ALT_PRESETS[0], list: matchAltKeys(ALT_PRESETS[0].keys, ALT_PRESETS[0].trap) };
    var hit = ALT_PRESETS.find(function (p) {
      return norm(p.label).indexOf(q) >= 0 || p.keys.some(function (k) { return q.indexOf(k) >= 0 || k.indexOf(q) >= 0; });
    });
    if (hit) return { preset: hit, list: matchAltKeys(hit.keys, hit.trap) };
    var toks = q.split(/\s+/).filter(function (w) { return w.length >= 2; });
    return { preset: { label: query, keys: toks, trap: 'Paywall / subscription' }, list: matchAltKeys(toks, 'Paywall / subscription') };
  }

  function matchAltKeys(keys, trap) {
    return APPS.filter(function (a) {
      if (trap && a.top_complaint === trap) return false;
      var hay = (a.title + ' ' + (a.genre || '') + ' ' + (a.reasons || []).join(' ')).toLowerCase();
      return keys.some(function (k) { return hay.indexOf(k) >= 0; });
    }).sort(function (a, b) {
      var ca = (isNoSub(a) ? 10 : 0) + (isFreeClean(a) ? 10 : 0) + (a.score || 0);
      var cb = (isNoSub(b) ? 10 : 0) + (isFreeClean(b) ? 10 : 0) + (b.score || 0);
      return cb - ca;
    }).slice(0, 6);
  }

  function ensureAltBox() {
    var main = document.getElementById('main');
    if (!main || !BOARD) return;
    var pg = currentPage();
    var existing = document.getElementById('afpAltBox');
    var showHere = (pg === 'ask' || pg === 'tonight' || pg === '');
    if (!showHere) { if (existing) existing.hidden = true; return; }
    if (!existing) {
      existing = document.createElement('section');
      existing.id = 'afpAltBox';
      existing.className = 'afp-alt';
      existing.setAttribute('aria-label', 'Free Alternative To comparison cards');
      if (pg === 'ask') main.parentNode.insertBefore(existing, main);
      else main.parentNode.insertBefore(existing, main.nextSibling);
    }
    existing.hidden = false;

    var res = findAlternatives(ALT_Q);
    existing.innerHTML =
      '<h3>Alternative To — Clean AU Replacements</h3>' +
      '<p class="afp-alt-sub">Instant offline lookup against today\'s verified AU scan (' + esc(BOARD.day || '') + ') — zero AI guesswork, surfacing apps without paywall or ad-spam complaints.</p>' +
      '<div class="afp-alt-bar">' +
        '<input type="search" id="afpAltIn" value="' + esc(ALT_Q) + '" placeholder="Type a paid or ad-heavy app (e.g. CamScanner, Picsart, MyFitnessPal, Sudoku)..." aria-label="Find a clean alternative to an app">' +
      '</div>' +
      '<div class="afp-alt-presets" role="group" aria-label="Popular paid app alternatives">' +
        ALT_PRESETS.map(function (p) {
          var on = norm(ALT_Q) === norm(p.label) || (!ALT_Q && p === ALT_PRESETS[0]);
          return '<button type="button" class="afp-chip" data-afp-alt="' + esc(p.label) + '" aria-pressed="' + (on ? 'true' : 'false') + '">Alt to ' + esc(p.label) + '</button>';
        }).join('') +
      '</div>' +
      (res.list.length
        ? '<p class="afp-count" style="margin:6px 0 0">Clean AU alternatives for <b>' + esc(res.preset.label) + '</b> (avoiding ' + esc(res.preset.trap) + '):</p>' +
          '<div class="afp-grid">' + res.list.map(function (a) { return renderAppCard(a, '', 'Alt pick'); }).join('') + '</div>'
        : '<p class="afp-meta" style="margin:8px 0 0">No matching verified alternatives in today\'s scan for "' + esc(ALT_Q) + '". Try one of the preset chips above.</p>');

    var aIn = existing.querySelector('#afpAltIn');
    if (aIn) {
      aIn.oninput = function () {
        var pos = aIn.selectionStart;
        ALT_Q = aIn.value;
        clearTimeout(ensureAltBox._t);
        ensureAltBox._t = setTimeout(function () {
          ensureAltBox();
          var again = document.getElementById('afpAltIn');
          if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (e) {} }
        }, 30);
      };
    }
  }

  /* ---- 3. Inject Compare / Shortlist Buttons on Native Rendered App Rows ---- */
  function decorateNativeRows() {
    if (!APPS.length) return;
    var main = document.getElementById('main');
    if (!main) return;
    [].forEach.call(main.querySelectorAll('table tbody tr td:first-child'), function (td) {
      if (td.querySelector('.afp-inline-acts')) return;
      var aTag = td.querySelector('a');
      var txt = norm(aTag ? aTag.textContent : td.textContent);
      var app = BY_TITLE[txt];
      if (!app) return;
      var wrap = document.createElement('div');
      wrap.className = 'afp-inline-acts';
      var inCmp = CMP_IDS.indexOf(app.id) >= 0;
      var inSl = !!SHORTLIST[app.id];
      wrap.innerHTML =
        '<button type="button" class="afp-mini-btn" data-afp-cmp="' + esc(app.id) + '" aria-pressed="' + (inCmp ? 'true' : 'false') + '">' + (inCmp ? '\u2713 Compare' : '+ Compare') + '</button>' +
        '<button type="button" class="afp-mini-btn" data-afp-sl="' + esc(app.id) + '" aria-pressed="' + (inSl ? 'true' : 'false') + '">' + (inSl ? '\u2605 Saved' : '\u2606 Save') + '</button>';
      td.appendChild(wrap);
    });
  }

  /* ---- Build-to-Win Opportunity Radar Scoring (Demand x Fixable Complaints / Build Effort) ---- */
  function extractComplaintPct(a) {
    var reasons = a.reasons || [];
    for (var i = 0; i < reasons.length; i++) {
      var m = /(\d+(?:\.\d+)?)%\s+of\s+(?:recent|bad)\s+reviews/i.exec(reasons[i] || '');
      if (m) return parseFloat(m[1]);
    }
    return a.gap ? Math.round(a.gap * 35) : 0;
  }

  function extractUserQuote(a) {
    var reasons = a.reasons || [];
    for (var i = 0; i < reasons.length; i++) {
      if (/^a user:/i.test(reasons[i] || '')) {
        return String(reasons[i]).replace(/^a user:\s*/i, '').replace(/^[\s"'“”]+|[\s"'“”]+$/g, '').slice(0, 150);
      }
    }
    return '';
  }

  function isTopGrossing(a) {
    return (a.reasons || []).some(function (r) { return /top-grossing/i.test(r || ''); });
  }

  function estimateEffort(a) {
    var hay = (a.title + ' ' + (a.genre || '') + ' ' + (a.reasons || []).join(' ')).toLowerCase();
    if (HEAVY_BUILD_RE.test(hay)) return 4.2;
    if (EASY_BUILD_RE.test(hay)) return 1.5;
    var g = String(a.genre || '').toLowerCase();
    if (/utilities|productivity|lifestyle|reference|weather|food|books|education/.test(g)) return 1.8;
    if (/health|fitness|finance|photo|business|travel|navigation/.test(g)) return 2.4;
    if (a.kind === 'game') return 2.8;
    return 2.6;
  }

  function effortLabel(e) {
    if (e <= 1.8) return 'Low (' + e.toFixed(1) + '/5)';
    if (e <= 2.8) return 'Medium (' + e.toFixed(1) + '/5)';
    return 'High (' + e.toFixed(1) + '/5)';
  }

  function whyWeCanBeat(a, pct, grossing) {
    var c = String(a.top_complaint || '');
    var rev = grossing ? ' Already in a top-grossing chart, proving users pay.' : '';
    if (AD_TRAP_RE.test(c)) {
      return 'Users love the core concept but ' + (pct ? pct.toFixed(0) + '% of recent reviews' : 'many reviews') + ' hate forced ad spam. Beat them with a clean, fast, offline-first build and a fair one-time unlock.' + rev;
    }
    if (SUB_TRAP_RE.test(c)) {
      return 'Incumbent locks basic features behind an aggressive subscription (' + (pct ? pct.toFixed(0) + '% complaint share' : 'top complaint') + '). Beat them with an honest free core + transparent one-off pro upgrade.' + rev;
    }
    if (BUG_TRAP_RE.test(c)) {
      return 'Demand is proven but reliability and broken saves frustrate users. Beat them with rock-solid local IndexedDB storage, zero crashes, and offline-first polish.' + rev;
    }
    return 'Strong store demand with fixable UX friction (' + (c || 'user complaints') + '). Beat them with a cleaner, simpler, ad-free AU-ready release.' + rev;
  }

  function scoreOpportunity(a) {
    var grossing = isTopGrossing(a);
    var pct = extractComplaintPct(a);
    var demandRaw = (a.demand != null ? a.demand * 100 : (a.score || 40));
    var demandScore = Math.min(100, Math.round(demandRaw + (grossing ? 14 : 0) + (a.countries >= 5 ? 6 : 0) + (a.value && a.value <= 25 ? 6 : 0)));
    var c = String(a.top_complaint || '');
    var fixMult = AD_TRAP_RE.test(c) ? 1.0 : SUB_TRAP_RE.test(c) ? 0.95 : BUG_TRAP_RE.test(c) ? 0.85 : c ? 0.78 : 0.25;
    var fixableScore = Math.min(100, Math.round(((a.gap || 0) * 65 + Math.min(pct, 50) * 0.85) * fixMult));
    var effort = estimateEffort(a);
    var opp = Math.min(99, Math.round((demandScore * fixableScore) / (effort * 62)));
    var hay = (a.title + ' ' + (a.genre || '') + ' ' + (a.reasons || []).join(' ')).toLowerCase();
    var staticZero = effort <= 2.2 && !HEAVY_BUILD_RE.test(hay);
    var highDemandWeak = (demandScore >= 65 || grossing || (a.score || 0) >= 60) && (fixableScore >= 50 || pct >= 16 || (a.gap || 0) >= 0.5);
    var lowComp = effort <= 2.6 && (a.gap || 0) >= 0.42 && (!grossing || (a.countries != null && a.countries <= 3));
    var hostingCost = staticZero ? '$0/mo Static PWA + Android WebView' : effort <= 3.0 ? 'Low-cost static shell + optional sync' : 'Requires live backend / server infra';
    var stackRec = staticZero
      ? 'Vanilla HTML/CSS/JS + IndexedDB offline storage + Service Worker (Studio Hull Backbone Kit)'
      : 'Modular Studio Hull WebView shell + lightweight REST/cache layer';
    var buildNote = staticZero
      ? 'Runs 100% on-device with zero server bills, instant cold start, and full offline support — ideal Studio Hull fast build.'
      : effort <= 2.8
        ? 'Focused single-purpose scope that can ship as a clean v1 without heavy cloud infrastructure.'
        : 'Higher scope or live-service expectations — only tackle after validating a narrow sub-niche.';
    return {
      app: a,
      demand: demandScore,
      fixable: fixableScore,
      effort: effort,
      opp: opp,
      pct: pct,
      grossing: grossing,
      staticZero: staticZero,
      highDemandWeak: highDemandWeak,
      lowComp: lowComp,
      hostingCost: hostingCost,
      stackRec: stackRec,
      buildNote: buildNote,
      quote: extractUserQuote(a),
      why: whyWeCanBeat(a, pct, grossing)
    };
  }

  function ensureWinDrawer() {
    var dlg = document.getElementById('afpWinDlg');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'afpWinDlg';
      dlg.className = 'afp-win-dlg';
      dlg.setAttribute('aria-label', 'Why This Wins Breakdown');
      dlg.addEventListener('click', function (ev) { if (ev.target === dlg) dlg.close(); });
      document.body.appendChild(dlg);
    }
    return dlg;
  }

  function openWinDrawer(id) {
    var a = BY_ID[id];
    if (!a) return;
    var o = scoreOpportunity(a);
    var inPipe = !!PIPELINE[a.id];
    var inCmp = CMP_IDS.indexOf(a.id) >= 0;
    var reasons = (a.reasons || []).filter(function (r) { return r && !/^a user:/i.test(r); });
    var flags = [];
    if (o.staticZero) flags.push('<span class="afp-badge ok">$0/mo Static Build</span>');
    if (o.highDemandWeak) flags.push('<span class="afp-badge warn">High Demand + Weak #1</span>');
    if (o.lowComp) flags.push('<span class="afp-badge ok">Low Competition</span>');
    if (o.grossing) flags.push('<span class="afp-badge">Top-Grossing Signal</span>');
    var storeLink = a.url && /^https?:\/\//.test(a.url)
      ? '<a class="afp-btn cta" href="' + esc(a.url) + '" target="_blank" rel="noopener">Inspect AU Store &nearr;</a>'
      : '';

    var dlg = ensureWinDrawer();
    dlg.innerHTML =
      '<div class="afp-win-hd">' +
        '<div>' +
          '<span class="afp-radar-pill">WHY THIS WINS</span>' +
          '<h3>' + esc(a.title) + '</h3>' +
          '<div class="afp-win-sub">' + esc(formatCategory(a)) + (a.countries != null ? ' · ' + a.countries + ' storefronts' : '') + (a.released ? ' · Released ' + esc(a.released) : '') + '</div>' +
        '</div>' +
        '<button type="button" class="afp-dlg-x" data-afp-win-close="1" aria-label="Close breakdown">&times;</button>' +
      '</div>' +
      '<div class="afp-win-body">' +
        '<div class="afp-win-kpis">' +
          '<div class="afp-opp-m"><small>Opp Score</small><b class="afp-win-hi">' + o.opp + '/99</b></div>' +
          '<div class="afp-opp-m"><small>Demand</small><b>' + o.demand + '/100</b></div>' +
          '<div class="afp-opp-m"><small>Fixable</small><b>' + o.fixable + '/100</b></div>' +
          '<div class="afp-opp-m"><small>Effort</small><b>' + o.effort.toFixed(1) + '/5</b></div>' +
        '</div>' +
        (flags.length ? '<div class="afp-badges" style="margin-bottom:12px">' + flags.join('') + '</div>' : '') +
        '<section class="afp-win-sec">' +
          '<h4>1. Exact Competitor Flaws (Live Store Reviews)</h4>' +
          '<div class="afp-badges" style="margin-bottom:8px">' +
            '<span class="afp-badge bad">Primary Flaw: ' + esc(a.top_complaint || 'UX friction') + (o.pct ? ' (' + o.pct.toFixed(0) + '% of recent reviews)' : '') + '</span>' +
            (a.gap != null ? '<span class="afp-badge">Complaint Gap: ' + Math.round(a.gap * 100) + '%</span>' : '') +
          '</div>' +
          (reasons.length
            ? '<ul class="afp-win-ul">' + reasons.slice(0, 5).map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul>'
            : '<p class="afp-meta">Tracked in today\'s AU scan (' + esc((BOARD && BOARD.day) || 'today') + ').</p>') +
          (o.quote ? '<blockquote class="afp-win-quote">&ldquo;' + esc(o.quote) + '&rdquo;</blockquote>' : '') +
        '</section>' +
        '<section class="afp-win-sec">' +
          '<h4>2. Studio Hull Buildability Blueprint</h4>' +
          '<dl class="afp-win-dl">' +
            '<div><dt>Hosting &amp; Running Cost</dt><dd><b>' + esc(o.hostingCost) + '</b></dd></div>' +
            '<div><dt>Recommended Stack</dt><dd>' + esc(o.stackRec) + '</dd></div>' +
            '<div><dt>Build Complexity</dt><dd>' + esc(effortLabel(o.effort)) + ' — ' + esc(o.buildNote) + '</dd></div>' +
            '<div><dt>Winning Product Wedge</dt><dd>' + esc(o.why) + '</dd></div>' +
          '</dl>' +
        '</section>' +
        '<div class="afp-win-acts">' +
          '<button type="button" class="afp-btn ' + (inPipe ? 'pri' : 'cta') + '" data-afp-pipe="' + esc(a.id) + '" aria-pressed="' + (inPipe ? 'true' : 'false') + '">' + (inPipe ? '\u2713 In Build Pipeline' : '+ Save to Build Pipeline') + '</button>' +
          '<button type="button" class="afp-btn" data-afp-cmp="' + esc(a.id) + '" aria-pressed="' + (inCmp ? 'true' : 'false') + '">' + (inCmp ? '\u2713 Comparing' : '+ Compare') + '</button>' +
          storeLink +
        '</div>' +
      '</div>';
    if (!dlg.open) dlg.showModal();
  }

  function ensureOpportunityRadar() {
    var main = document.getElementById('main');
    if (!main || !BOARD) return;
    var pg = currentPage();
    var existing = document.getElementById('afpRadar');
    var showHere = (pg === 'tonight' || pg === 'items' || pg === '' || pg === 'top');
    if (!showHere) { if (existing) existing.hidden = true; return; }
    if (!existing) {
      existing = document.createElement('section');
      existing.id = 'afpRadar';
      existing.className = 'afp-radar';
      existing.setAttribute('aria-label', 'Build-to-Win Opportunity Radar');
      var noTrap = document.getElementById('afpNoTrap');
      if (noTrap && noTrap.nextSibling) main.parentNode.insertBefore(existing, noTrap.nextSibling);
      else main.parentNode.insertBefore(existing, main);
    }
    existing.hidden = false;

    var scored = APPS.filter(function (a) { return !!a.top_complaint && (a.gap || 0) >= 0.35; }).map(scoreOpportunity);
    var matchFilter = function (o, key) {
      if (key === 'static0') return o.staticZero;
      if (key === 'weak1') return o.highDemandWeak;
      if (key === 'lowcomp') return o.lowComp;
      if (key === 'grossing') return o.grossing;
      if (key === 'ads') return AD_TRAP_RE.test(o.app.top_complaint || '');
      if (key === 'paywall') return SUB_TRAP_RE.test(o.app.top_complaint || '');
      if (key === 'bugs') return BUG_TRAP_RE.test(o.app.top_complaint || '');
      return o.effort <= 3.2;
    };
    var filtered = scored.filter(function (o) { return matchFilter(o, RADAR_FILTER); });

    filtered.sort(function (a, b) {
      if (RADAR_SORT === 'effort') return (a.effort - b.effort) || (b.opp - a.opp);
      if (RADAR_SORT === 'pct') return (b.pct - a.pct) || (b.opp - a.opp);
      if (RADAR_SORT === 'demand') return (b.demand - a.demand) || (b.opp - a.opp);
      return (b.opp - a.opp) || (b.demand - a.demand);
    });

    var pipeCount = Object.keys(PIPELINE).length;
    var filterTabs = [
      ['all', 'All', scored.filter(function (o) { return matchFilter(o, 'all'); }).length],
      ['static0', '$0/mo Static Build', scored.filter(function (o) { return matchFilter(o, 'static0'); }).length],
      ['weak1', 'High Demand + Weak #1', scored.filter(function (o) { return matchFilter(o, 'weak1'); }).length],
      ['lowcomp', 'Low Competition', scored.filter(function (o) { return matchFilter(o, 'lowcomp'); }).length],
      ['ads', 'Ad-Spam Flaw', scored.filter(function (o) { return matchFilter(o, 'ads'); }).length],
      ['paywall', 'Paywall Flaw', scored.filter(function (o) { return matchFilter(o, 'paywall'); }).length],
      ['bugs', 'Bug / Crash Flaw', scored.filter(function (o) { return matchFilter(o, 'bugs'); }).length],
      ['grossing', 'Top-Grossing', scored.filter(function (o) { return matchFilter(o, 'grossing'); }).length]
    ];

    existing.innerHTML =
      '<div class="afp-radar-hd">' +
        '<div class="afp-radar-title">' +
          '<span class="afp-radar-pill">BUILD-TO-WIN RADAR</span>' +
          '<h3>Easy-to-Beat Store Opportunities</h3>' +
        '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">' +
          '<button type="button" class="afp-btn pri" data-afp-open="pipeline">Build Pipeline (' + pipeCount + ')</button>' +
          '<button type="button" class="afp-btn" data-afp-radar-toggle="1" aria-expanded="' + (RADAR_OPEN ? 'true' : 'false') + '">' + (RADAR_OPEN ? 'Collapse Radar' : 'Open Radar (' + filtered.length + ')') + '</button>' +
        '</div>' +
      '</div>' +
      '<p class="afp-radar-sub">Scored from today\'s verified store scan (' + esc(BOARD.day || 'today') + ') by <b>Demand &times; Fixable Complaints &divide; Build Effort</b> — filter for $0/mo static builds, weak incumbents, or low-competition gaps, and inspect Studio Hull buildability.</p>' +
      (RADAR_OPEN
        ? '<div class="afp-radar-bar">' +
            '<div class="afp-chiprow" role="group" aria-label="Opportunity Radar filters" style="padding-bottom:2px">' +
              filterTabs.map(function (t) {
                return '<button type="button" class="afp-chip" data-afp-rf="' + t[0] + '" aria-pressed="' + (RADAR_FILTER === t[0] ? 'true' : 'false') + '">' + esc(t[1]) + ' <small>' + t[2] + '</small></button>';
              }).join('') +
            '</div>' +
            '<select id="afpRadarSort" class="afp-radar-sort" aria-label="Sort opportunities">' +
              '<option value="opp"' + (RADAR_SORT === 'opp' ? ' selected' : '') + '>Sort: Opportunity Score</option>' +
              '<option value="effort"' + (RADAR_SORT === 'effort' ? ' selected' : '') + '>Sort: Easiest to Build</option>' +
              '<option value="pct"' + (RADAR_SORT === 'pct' ? ' selected' : '') + '>Sort: Highest Complaint %</option>' +
              '<option value="demand"' + (RADAR_SORT === 'demand' ? ' selected' : '') + '>Sort: Highest Demand</option>' +
            '</select>' +
          '</div>' +
          (filtered.length
            ? '<div class="afp-grid">' + filtered.slice(0, RADAR_LIMIT).map(function (o) {
                var a = o.app;
                var inPipe = !!PIPELINE[a.id];
                var storeLink = a.url && /^https?:\/\//.test(a.url)
                  ? '<a class="afp-btn" href="' + esc(a.url) + '" target="_blank" rel="noopener">Store</a>'
                  : '';
                return '<article class="afp-opp-card">' +
                  '<div class="afp-card-hd">' +
                    '<h4 class="afp-title">' + esc(a.title) + '</h4>' +
                    '<span class="afp-score" title="Build-to-Win Opportunity Score">' + o.opp + '</span>' +
                  '</div>' +
                  '<div class="afp-badges">' +
                    '<span class="afp-badge bad">' + esc(a.top_complaint) + (o.pct ? ' · ' + o.pct.toFixed(0) + '%' : '') + '</span>' +
                    (o.staticZero ? '<span class="afp-badge ok">$0/mo Static</span>' : '') +
                    (o.highDemandWeak ? '<span class="afp-badge warn">Weak #1</span>' : '') +
                    '<span class="afp-badge ' + (o.effort <= 1.8 ? 'ok' : '') + '">' + esc(effortLabel(o.effort)) + '</span>' +
                    (a.genre ? '<span class="afp-badge">' + esc(cleanGenre(a.genre)) + '</span>' : '') +
                  '</div>' +
                  '<div class="afp-opp-metrics">' +
                    '<div class="afp-opp-m"><small>Demand</small><b>' + o.demand + '/100</b></div>' +
                    '<div class="afp-opp-m"><small>Fixable</small><b>' + o.fixable + '/100</b></div>' +
                    '<div class="afp-opp-m"><small>Effort</small><b>' + o.effort.toFixed(1) + '/5</b></div>' +
                  '</div>' +
                  '<div class="afp-opp-why"><b>Why we can beat it:</b> ' + esc(o.why) + '</div>' +
                  (o.quote ? '<div class="afp-opp-quote">' + esc(o.quote) + '</div>' : '') +
                  '<div class="afp-card-acts">' +
                    '<button type="button" class="afp-btn pri" data-afp-win="' + esc(a.id) + '">Why This Wins</button>' +
                    '<button type="button" class="afp-btn ' + (inPipe ? 'pri' : 'cta') + '" data-afp-pipe="' + esc(a.id) + '" aria-pressed="' + (inPipe ? 'true' : 'false') + '">' + (inPipe ? '\u2713 Pipeline' : '+ Pipeline') + '</button>' +
                    storeLink +
                  '</div>' +
                '</article>';
              }).join('') + '</div>' +
              (filtered.length > RADAR_LIMIT
                ? '<div style="margin-top:12px;display:flex;justify-content:center"><button type="button" class="afp-btn" data-afp-radar-more="1">Show more opportunities (' + Math.min(filtered.length, RADAR_LIMIT + 6) + ' of ' + filtered.length + ')</button></div>'
                : '')
            : '<p class="afp-meta" style="margin:8px 0 0">No opportunities match that filter right now. Try switching back to All.</p>')
        : '');

    var sortEl = existing.querySelector('#afpRadarSort');
    if (sortEl) {
      sortEl.onchange = function () {
        RADAR_SORT = sortEl.value;
        ensureOpportunityRadar();
      };
    }
  }

  /* ---- 4. Floating Compare Tray & Native <dialog> ---- */
  function renderTray() {
    var tray = document.getElementById('afpTray');
    if (!tray) {
      tray = document.createElement('div');
      tray.id = 'afpTray';
      tray.className = 'afp-tray';
      tray.setAttribute('role', 'region');
      tray.setAttribute('aria-label', 'Compare, Switch List and Build Pipeline bar');
      document.body.appendChild(tray);
    }
    var slCount = Object.keys(SHORTLIST).length;
    var pipeCount = Object.keys(PIPELINE).length;
    var cmpCount = CMP_IDS.filter(function (id) { return !!BY_ID[id]; }).length;
    if (!cmpCount && !slCount && !pipeCount) { tray.hidden = true; return; }
    tray.hidden = false;
    tray.innerHTML =
      '<span class="afp-tray-lbl">' + cmpCount + ' compare · ' + pipeCount + ' pipeline</span>' +
      (cmpCount ? '<button type="button" class="afp-btn cta" data-afp-open="compare">' + (cmpCount >= 2 ? 'Compare now (' + cmpCount + ')' : 'Compare (' + cmpCount + '/3)') + '</button>' : '') +
      '<button type="button" class="afp-btn" data-afp-open="pipeline">Build Pipeline (' + pipeCount + ')</button>' +
      '<button type="button" class="afp-btn" data-afp-open="shortlist">Switch List (' + slCount + ')</button>' +
      (cmpCount ? '<button type="button" class="afp-btn" data-afp-cmp-clear="1">Clear</button>' : '');
  }

  function ensureDialog() {
    var dlg = document.getElementById('afpDlg');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'afpDlg';
      dlg.className = 'afp-dlg';
      dlg.setAttribute('aria-label', 'Side-by-side App Compare and Switch List');
      dlg.addEventListener('click', function (ev) { if (ev.target === dlg) dlg.close(); });
      document.body.appendChild(dlg);
    }
    return dlg;
  }

  function renderDialog() {
    var dlg = ensureDialog();
    var apps = CMP_IDS.map(function (id) { return BY_ID[id]; }).filter(Boolean);
    var slIds = Object.keys(SHORTLIST);
    var pipeIds = Object.keys(PIPELINE);

    var bodyHtml = '';
    if (DLG_TAB === 'compare') {
      if (apps.length < 2) {
        bodyHtml = '<p style="margin:6px 0 0">Tap <b>+ Compare</b> on any 2 or 3 apps to compare paywall traps, ad complaints, offline readiness, and scores side-by-side.</p>';
      } else {
        var rows = [
          ['Score', function (a) { return '<span class="afp-score">' + esc(a.score != null ? a.score : '-') + '</span>'; }],
          ['Trend', function (a) { return esc(a.badge || '-'); }],
          ['Subscription / Paywall', function (a) { return isNoSub(a) ? '<span class="afp-badge ok">No paywall complaints</span>' : '<span class="afp-badge bad">Paywall complaints</span>'; }],
          ['Ad Load', function (a) { return isFreeClean(a) ? '<span class="afp-badge ok">No ad spam</span>' : '<span class="afp-badge warn">Too many ads</span>'; }],
          ['Offline Ready', function (a) { return isOffline(a) ? '<span class="afp-badge ok">Yes (signal match)</span>' : 'Online / unverified'; }],
          ['Open-Source', function (a) { return isOpenSource(a) ? '<span class="afp-badge ok">Open-source</span>' : 'Proprietary'; }],
          ['Category', function (a) { return esc(formatCategory(a)); }],
          ['Countries Tracked', function (a) { return esc(a.countries != null ? a.countries + ' (AU verified)' : 'AU'); }],
          ['Released', function (a) { return esc(a.released || '-'); }],
          ['Top Signal', function (a) { return esc((a.reasons || []).slice(0, 2).join(' · ') || '-'); }],
          ['AU Store Link', function (a) { return a.url ? '<a class="afp-btn cta" href="' + esc(a.url) + '" target="_blank" rel="noopener">Open store</a>' : '-'; }]
        ];
        bodyHtml = '<div class="afp-cmp-scroll"><table class="afp-cmp-tbl"><thead><tr><th>Signal</th>' +
          apps.map(function (a) {
            return '<th><div style="margin-bottom:6px">' + esc(a.title) + '</div><button type="button" class="afp-mini-btn" data-afp-cmp="' + esc(a.id) + '">Remove</button></th>';
          }).join('') + '</tr></thead><tbody>' +
          rows.map(function (r) {
            return '<tr><td>' + r[0] + '</td>' + apps.map(function (a) { return '<td>' + r[1](a) + '</td>'; }).join('') + '</tr>';
          }).join('') + '</tbody></table></div>';
      }
    } else if (DLG_TAB === 'pipeline') {
      bodyHtml =
        '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px">' +
          '<span><b>Build Pipeline (Offline IndexedDB)</b> · ' + pipeIds.length + ' opportunity' + (pipeIds.length === 1 ? '' : 'ies') + '</span>' +
          (pipeIds.length ? '<button type="button" class="afp-btn cta" data-afp-pipe-csv="1">Export Pipeline CSV</button>' : '') +
        '</div>' +
        (pipeIds.length ? pipeIds.map(function (id) {
          var p = PIPELINE[id];
          var a = BY_ID[id] || p;
          var stages = ['Research', 'Spec', 'Building', 'Launched'];
          return '<div class="afp-sl-item">' +
            '<div><b>' + esc(a.title || id) + '</b><div class="afp-meta">' + esc([cleanGenre(a.genre), p.opp != null ? 'Opp ' + p.opp : '', p.effort != null ? 'Effort ' + Number(p.effort).toFixed(1) + '/5' : '', a.top_complaint ? 'Flaw: ' + a.top_complaint : ''].filter(Boolean).join(' · ')) + '</div>' +
            (p.why ? '<div class="afp-meta" style="margin-top:3px">' + esc(p.why) + '</div>' : '') + '</div>' +
            '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">' +
              '<select class="afp-pipe-stage" data-afp-pstage="' + esc(id) + '" aria-label="Build stage">' +
                stages.map(function (st) { return '<option value="' + st + '"' + ((p.stage || 'Research') === st ? ' selected' : '') + '>' + st + '</option>'; }).join('') +
              '</select>' +
              '<button type="button" class="afp-mini-btn" data-afp-pipe="' + esc(id) + '">Remove</button>' +
            '</div>' +
            '<input type="text" class="afp-sl-note" data-afp-pnote="' + esc(id) + '" value="' + esc(p.note || '') + '" placeholder="Build plan / monetisation idea (e.g. ad-free $4.99 one-time)...">' +
          '</div>';
        }).join('') : '<p>Your Build Pipeline is empty. Tap <b>+ Save to Build Pipeline</b> on any Build-to-Win Opportunity card to queue it offline in IndexedDB.</p>');
    } else {
      bodyHtml =
        '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px">' +
          '<span><b>My Switch List (Offline IndexedDB)</b> · ' + slIds.length + ' saved app' + (slIds.length === 1 ? '' : 's') + '</span>' +
          (slIds.length ? '<button type="button" class="afp-btn" data-afp-csv="1">Export CSV</button>' : '') +
        '</div>' +
        (slIds.length ? slIds.map(function (id) {
          var s = SHORTLIST[id];
          var a = BY_ID[id] || s;
          var inCmp = CMP_IDS.indexOf(id) >= 0;
          return '<div class="afp-sl-item">' +
            '<div><b>' + esc(a.title || id) + '</b><div class="afp-meta">' + esc([cleanGenre(a.genre), a.score != null ? 'Score ' + a.score : '', a.top_complaint ? 'Note: ' + a.top_complaint : 'No trap complaints'].filter(Boolean).join(' · ')) + '</div></div>' +
            '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
              '<button type="button" class="afp-mini-btn" data-afp-cmp="' + esc(id) + '" aria-pressed="' + (inCmp ? 'true' : 'false') + '">' + (inCmp ? '\u2713 Compare' : '+ Compare') + '</button>' +
              '<button type="button" class="afp-mini-btn" data-afp-sl="' + esc(id) + '">Remove</button>' +
            '</div>' +
            '<input type="text" class="afp-sl-note" data-afp-note="' + esc(id) + '" value="' + esc(s.note || '') + '" placeholder="Switch note (replacing which app, why...)">' +
          '</div>';
        }).join('') : '<p>Your Switch List is empty. Tap <b>\u2606 Save</b> on any app to save it offline in IndexedDB.</p>');
    }

    dlg.innerHTML =
      '<div class="afp-dlg-hd">' +
        '<div class="afp-dlg-tabs" role="tablist">' +
          '<button type="button" role="tab" data-afp-tab="pipeline" aria-selected="' + (DLG_TAB === 'pipeline' ? 'true' : 'false') + '">Build Pipeline (' + pipeIds.length + ')</button>' +
          '<button type="button" role="tab" data-afp-tab="compare" aria-selected="' + (DLG_TAB === 'compare' ? 'true' : 'false') + '">Compare (' + apps.length + '/3)</button>' +
          '<button type="button" role="tab" data-afp-tab="shortlist" aria-selected="' + (DLG_TAB === 'shortlist' ? 'true' : 'false') + '">My Switch List (' + slIds.length + ')</button>' +
        '</div>' +
        '<button type="button" class="afp-dlg-x" data-afp-close="1" aria-label="Close">&times;</button>' +
      '</div>' +
      '<div class="afp-dlg-body">' + bodyHtml + '</div>';
  }

  function exportSwitchCSV() {
    var ids = Object.keys(SHORTLIST);
    if (!ids.length) return;
    var cell = function (v) { var s = String(v == null ? '' : v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    var lines = [['Title', 'Genre', 'Score', 'Complaint Signal', 'Offline Ready', 'Open-Source', 'Store URL', 'Notes'].map(cell).join(',')];
    ids.forEach(function (id) {
      var s = SHORTLIST[id], a = BY_ID[id] || s;
      lines.push([a.title || id, a.genre || '', a.score != null ? a.score : '', a.top_complaint || 'None', isOffline(a) ? 'Yes' : 'No', isOpenSource(a) ? 'Yes' : 'No', a.url || '', s.note || ''].map(cell).join(','));
    });
    var blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = 'app-finder-switch-list-' + (BOARD && BOARD.day || 'export') + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast('Exported ' + ids.length + ' apps to CSV');
  }

  function exportPipelineCSV() {
    var ids = Object.keys(PIPELINE);
    if (!ids.length) return;
    var cell = function (v) { var s = String(v == null ? '' : v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    var lines = [['Title', 'Genre', 'Kind', 'Opportunity Score', 'Demand', 'Fixable Complaints', 'Build Effort (1-5)', 'Top Complaint', 'Why We Can Beat It', 'Stage', 'Store URL', 'Build Notes'].map(cell).join(',')];
    ids.forEach(function (id) {
      var p = PIPELINE[id], a = BY_ID[id] || p;
      lines.push([a.title || id, a.genre || '', a.kind || '', p.opp != null ? p.opp : '', p.demand != null ? p.demand : '', p.fixable != null ? p.fixable : '', p.effort != null ? Number(p.effort).toFixed(1) : '', a.top_complaint || '', p.why || '', p.stage || 'Research', a.url || '', p.note || ''].map(cell).join(','));
    });
    var blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = 'app-finder-build-pipeline-' + (BOARD && BOARD.day || 'export') + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast('Exported ' + ids.length + ' build opportunities to CSV');
  }

  function syncButtons() {
    [].forEach.call(document.querySelectorAll('[data-afp-cmp]'), function (b) {
      var on = CMP_IDS.indexOf(b.dataset.afpCmp) >= 0;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.textContent = on ? (b.classList.contains('afp-mini-btn') ? '\u2713 Compare' : '\u2713 Comparing') : '+ Compare';
    });
    [].forEach.call(document.querySelectorAll('[data-afp-sl]'), function (b) {
      var on = !!SHORTLIST[b.dataset.afpSl];
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.textContent = on ? '\u2605 Saved' : '\u2606 Save';
    });
  }

  /* ---- Event Delegation ---- */
  document.addEventListener('click', function (ev) {
    var chip = ev.target.closest && ev.target.closest('[data-afp-chip]');
    if (chip) {
      var k = chip.dataset.afpChip;
      if (ACTIVE_CHIPS.has(k)) ACTIVE_CHIPS.delete(k); else ACTIVE_CHIPS.add(k);
      ensureNoTrapBar();
      return;
    }
    if (ev.target.closest && ev.target.closest('[data-afp-clear]')) {
      ACTIVE_CHIPS.clear(); QUICK_Q = ''; ensureNoTrapBar(); return;
    }
    var altBtn = ev.target.closest && ev.target.closest('[data-afp-alt]');
    if (altBtn) {
      ALT_Q = altBtn.dataset.afpAlt; ensureAltBox(); return;
    }
    var cmpBtn = ev.target.closest && ev.target.closest('[data-afp-cmp]');
    if (cmpBtn) {
      var id = cmpBtn.dataset.afpCmp;
      var idx = CMP_IDS.indexOf(id);
      if (idx >= 0) CMP_IDS.splice(idx, 1);
      else {
        CMP_IDS.push(id);
        if (CMP_IDS.length > 3) { CMP_IDS.shift(); toast('Compare holds up to 3 apps'); }
      }
      saveState(); syncButtons(); renderTray();
      var d = document.getElementById('afpDlg'); if (d && d.open) renderDialog();
      return;
    }
    var slBtn = ev.target.closest && ev.target.closest('[data-afp-sl]');
    if (slBtn) {
      var sid = slBtn.dataset.afpSl;
      if (SHORTLIST[sid]) { delete SHORTLIST[sid]; toast('Removed from Switch List'); }
      else {
        var app = BY_ID[sid] || { id: sid, title: sid };
        SHORTLIST[sid] = { id: sid, title: app.title, genre: app.genre || '', score: app.score, top_complaint: app.top_complaint || null, url: app.url || '', note: '', savedAt: Date.now() };
        toast('Saved to offline Switch List');
      }
      saveState(); syncButtons(); renderTray();
      var d2 = document.getElementById('afpDlg'); if (d2 && d2.open) renderDialog();
      return;
    }
    var openBtn = ev.target.closest && ev.target.closest('[data-afp-open]');
    if (openBtn) {
      DLG_TAB = openBtn.dataset.afpOpen;
      renderDialog();
      var dlg = ensureDialog();
      if (!dlg.open) dlg.showModal();
      return;
    }
    var tabBtn = ev.target.closest && ev.target.closest('[data-afp-tab]');
    if (tabBtn) { DLG_TAB = tabBtn.dataset.afpTab; renderDialog(); return; }
    if (ev.target.closest && ev.target.closest('[data-afp-close]')) {
      var dlg2 = document.getElementById('afpDlg'); if (dlg2 && dlg2.open) dlg2.close(); return;
    }
    if (ev.target.closest && ev.target.closest('[data-afp-cmp-clear]')) {
      CMP_IDS = []; saveState(); syncButtons(); renderTray(); return;
    }
    if (ev.target.closest && ev.target.closest('[data-afp-csv]')) {
      exportSwitchCSV(); return;
    }
    if (ev.target.closest && ev.target.closest('[data-afp-pipe-csv]')) {
      exportPipelineCSV(); return;
    }
    if (ev.target.closest && ev.target.closest('[data-afp-radar-toggle]')) {
      RADAR_OPEN = !RADAR_OPEN; ensureOpportunityRadar(); return;
    }
    var rfBtn = ev.target.closest && ev.target.closest('[data-afp-rf]');
    if (rfBtn) {
      RADAR_FILTER = rfBtn.dataset.afpRf; RADAR_LIMIT = 6; ensureOpportunityRadar(); return;
    }
    if (ev.target.closest && ev.target.closest('[data-afp-radar-more]')) {
      RADAR_LIMIT += 6; ensureOpportunityRadar(); return;
    }
    var winBtn = ev.target.closest && ev.target.closest('[data-afp-win]');
    if (winBtn) {
      openWinDrawer(winBtn.dataset.afpWin);
      return;
    }
    if (ev.target.closest && ev.target.closest('[data-afp-win-close]')) {
      var wdlg = document.getElementById('afpWinDlg'); if (wdlg && wdlg.open) wdlg.close(); return;
    }
    var pipeBtn = ev.target.closest && ev.target.closest('[data-afp-pipe]');
    if (pipeBtn) {
      var pid = pipeBtn.dataset.afpPipe;
      if (PIPELINE[pid]) { delete PIPELINE[pid]; toast('Removed from Build Pipeline'); }
      else {
        var pApp = BY_ID[pid] || { id: pid, title: pid };
        var sc = scoreOpportunity(pApp);
        PIPELINE[pid] = {
          id: pid, title: pApp.title, genre: pApp.genre || '', kind: pApp.kind || '',
          top_complaint: pApp.top_complaint || '', url: pApp.url || '',
          opp: sc.opp, demand: sc.demand, fixable: sc.fixable, effort: sc.effort, why: sc.why,
          stage: 'Research', note: '', savedAt: Date.now()
        };
        toast('Saved to offline Build Pipeline');
      }
      saveState(); ensureOpportunityRadar(); renderTray();
      var d3 = document.getElementById('afpDlg'); if (d3 && d3.open) renderDialog();
      var wd3 = document.getElementById('afpWinDlg'); if (wd3 && wd3.open) openWinDrawer(pid);
      return;
    }
  });

  document.addEventListener('change', function (ev) {
    var inp = ev.target.closest && ev.target.closest('[data-afp-note]');
    if (inp) {
      var id = inp.dataset.afpNote;
      if (SHORTLIST[id]) { SHORTLIST[id].note = inp.value; saveState(); toast('Note saved offline'); }
      return;
    }
    var pNote = ev.target.closest && ev.target.closest('[data-afp-pnote]');
    if (pNote) {
      var pid2 = pNote.dataset.afpPnote;
      if (PIPELINE[pid2]) { PIPELINE[pid2].note = pNote.value; saveState(); toast('Build note saved offline'); }
      return;
    }
    var pStage = ev.target.closest && ev.target.closest('[data-afp-pstage]');
    if (pStage) {
      var pid3 = pStage.dataset.afpPstage;
      if (PIPELINE[pid3]) { PIPELINE[pid3].stage = pStage.value; saveState(); toast('Stage updated: ' + pStage.value); }
      return;
    }
  });

  /* ---- Boot & Hydrate from data/board.json ---- */
  function refreshAll() {
    scrubPrivateAppsDOM();
    ensureNoTrapBar();
    ensureOpportunityRadar();
    ensureAltBox();
    decorateNativeRows();
    renderTray();
  }

  function attachPrivateObservers() {
    if (window.__afPrivateObsAttached) return;
    var targets = [
      document.getElementById('main'),
      document.getElementById('strip'),
      document.getElementById('sub'),
      document.getElementById('hero')
    ].filter(Boolean);
    if (!targets.length) return;
    window.__afPrivateObsAttached = true;
    var obs = new MutationObserver(function () {
      scrubPrivateAppsDOM();
      decorateNativeRows();
    });
    targets.forEach(function (t) { obs.observe(t, { childList: true, subtree: true }); });
  }

  function boot() {
    scrubPrivateAppsDOM();
    attachPrivateObservers();
    loadIDB().then(function () {
      return Promise.all([
        fetch('data/board.json').then(function (r) { return r.json(); }),
        fetch('data/health.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
      ]);
    }).then(function (res) {
      BOARD = res[0] || {};
      HEALTH = res[1] || null;
      APPS = dedupeApps(BOARD.items || []);
      BY_ID = {};
      BY_TITLE = {};
      APPS.forEach(function (a) {
        BY_ID[a.id] = a;
        var nt = norm(a.title);
        if (nt && !BY_TITLE[nt]) BY_TITLE[nt] = a;
      });
      refreshAll();
      attachPrivateObservers();
      window.addEventListener('hashchange', function () { setTimeout(refreshAll, 40); });
    }).catch(function () {});
  }

  window.AFPro = {
    norm: norm,
    normPrivateText: normPrivateText,
    isPrivateText: isPrivateText,
    dedupeApps: dedupeApps,
    isPrivateApp: isPrivateApp,
    scoreOpportunity: scoreOpportunity,
    openWinDrawer: openWinDrawer,
    scanHealthBadge: scanHealthBadge
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
