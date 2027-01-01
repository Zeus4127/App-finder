/* App Finder - everything the daily scan does not write itself.
   1. Filter strip for apps in Australia's App Store
   2. Free instead of paid: one finder, used on free-apps.html and inside Ask
   3. Compare 2 or 3 apps, and Saved apps (kept on this device)
   4. Plain words, offline messages and layout fixes on top of the scan's own pages */

/* ---------- Preserved App Finder Phone Fix & Title Sync ---------- */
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
(function(){var q=new URLSearchParams(location.search).get('q');if(!q)return;var tries=0;(function go(){var s=document.getElementById('search'),rows=document.querySelector('main table tbody tr');
if(!s||!rows){if(++tries!==60)setTimeout(go,100);return;}s.value=q;s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));s.dispatchEvent(new KeyboardEvent('keyup',{key:'Enter',bubbles:true}));var h=document.querySelector('.top');if(h)h.classList.add('finding');})();})();
(function(){if(document.documentElement.dataset.view==='getapp')return;var T={'#/mine':'My apps','#/ask':'Ask','#/items':'All apps','#/free':'Free instead of paid'},V={mine:'#/mine',ask:'#/ask',items:'#/items',free:'#/free'};function name(){var n=T[location.hash||V[document.documentElement.dataset.view]],w=n?n+' | App Finder':'App Finder';if(document.title!==w)document.title=w;}
new MutationObserver(name).observe(document.querySelector('title'),{childList:true});window.addEventListener('hashchange',name);name();})();

/* ---------- Wave 14G Flagship Discovery, Instant Alternatives & Compare Engine ---------- */
(function () {
  'use strict';

  var LS_SWITCH = 'af_switch_list_v1';
  var LS_COMPARE = 'af_compare_ids_v1';
  var IDB_NAME = 'AppFinderSwitchList';
  var IDB_STORE = 'apps';
  var DATA_PATH = 'data/' + 'board' + '.json';

  var state = {
    loaded: false,
    day: '',
    allApps: [],
    auApps: [],
    byId: Object.create(null),
    byUrl: Object.create(null),
    byTitle: Object.create(null),
    filters: { pay: false, ads: false, offline: false, opp: false },
    searchQ: '',
    limit: 0,
    compareIds: [],
    switchIds: [],
    activeTab: 'compare',
    lastAltMs: 0,
    swaps: null,
    topic: null,
    altQ: ''
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function safeUrl(u) {
    var s = String(u || '').trim();
    return /^https:\/\//i.test(s) ? s : '';
  }

  function norm(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9+]+/g, ' ').trim();
  }

  function currentPage() {
    var h = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0];
    return h || document.documentElement.getAttribute('data-view') || 'top';
  }

  /* ---------- Honest Signal Helpers (derived strictly from live daily scan) ---------- */
  function isAuStore(app) {
    return /\/au\/|[?&]gl=au\b/i.test(app.url || '');
  }

  /* What the scan really knows about an app's reviews. It names only the MAIN complaint, and only
     when enough recent reviews were read. No reviews read means unknown, never clean. */
  function reviewInfo(app) {
    var info = { read: false, count: 0, pct: '', top: String(app.top_complaint || '') };
    (app.reasons || []).forEach(function (r) {
      var m = /^([\d.]+)% of recent reviews name '.*' \((\d+) read\)$/.exec(r);
      if (m) { info.read = true; info.pct = String(Math.round(Number(m[1]))); info.count = Number(m[2]); }
      else if (/stands out in its reviews$/.test(r)) info.read = true;
    });
    return info;
  }

  function isPaywallTop(info) { return /^paywall/i.test(info.top); }
  function isAdsTop(info) { return /^too many ads$/i.test(info.top); }
  function paywallNotFlagged(app) { var i = reviewInfo(app); return i.read && !isPaywallTop(i); }
  function adsNotFlagged(app) { var i = reviewInfo(app); return i.read && !isAdsTop(i); }

  /* The store name itself says it. We have not tested it. */
  function saysOffline(app) {
    return /\boffline\b|\bno\s*wi-?fi\b/i.test(app.title || '');
  }

  /* Popular or climbing, plus one clear complaint a better app could fix */
  function isBuildOpportunity(app) {
    var i = reviewInfo(app);
    return i.read && !!i.top && (Number(app.score) || 0) >= 45;
  }

  function reviewPill(app) {
    var i = reviewInfo(app);
    if (!i.read) return '<span class="af-pill">Not enough reviews yet</span>';
    if (!i.top) return '<span class="af-pill ok">No complaint stood out</span>';
    return '<span class="af-pill warn">Top complaint: ' + esc(i.top) + (i.count ? ' (' + esc(i.pct) + '% of ' + esc(i.count) + ' reviews)' : '') + '</span>';
  }

  function signalCell(app, isTop) {
    var i = reviewInfo(app);
    if (!i.read) return '<span class="af-pill">Not enough reviews yet</span>';
    if (isTop(i)) return '<span class="af-pill warn">Top complaint</span>';
    return '<span class="af-pill">Not the top complaint</span>';
  }

  function niceDay(s) {
    var m = /(\d{4})-(\d\d)-(\d\d)/.exec(s || '');
    return m ? Number(m[3]) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m[2] - 1] : '';
  }

  function pageSize() { return window.innerWidth <= 700 ? 4 : 12; }

  function fmtTrend(t) {
    var n = Number(t);
    if (!isFinite(n) || n === 0) return 'Steady';
    var pct = Math.round(n * 100);
    if (pct >= 100) return 'Climbing fast';
    return (pct > 0 ? 'Up ' : 'Down ') + Math.abs(pct) + '% this week';
  }

  /* ---------- Storage: localStorage + IndexedDB mirror ('Saved on this device') ---------- */
  function loadLocalIds(key, maxLen) {
    try {
      var arr = JSON.parse(localStorage.getItem(key) || '[]');
      if (!Array.isArray(arr)) return [];
      var clean = [];
      arr.forEach(function (id) {
        if (typeof id === 'string' && id && clean.indexOf(id) < 0) clean.push(id);
      });
      return maxLen ? clean.slice(0, maxLen) : clean;
    } catch (_) { return []; }
  }

  function saveLocalIds(key, arr) {
    try { localStorage.setItem(key, JSON.stringify(arr)); } catch (_) {}
  }

  function openSwitchIDB() {
    return new Promise(function (resolve, reject) {
      if (!('indexedDB' in window)) return reject(new Error('no-idb'));
      var req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE, { keyPath: 'id' });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function syncSwitchToIDB(ids) {
    openSwitchIDB().then(function (db) {
      var tx = db.transaction(IDB_STORE, 'readwrite');
      var st = tx.objectStore(IDB_STORE);
      st.clear();
      ids.forEach(function (id) { st.put({ id: id, savedAt: Date.now() }); });
    }).catch(function () {});
  }

  function hydrateSwitchFromIDB() {
    if (state.switchIds.length) return;
    openSwitchIDB().then(function (db) {
      return new Promise(function (resolve) {
        var tx = db.transaction(IDB_STORE, 'readonly');
        var req = tx.objectStore(IDB_STORE).getAll();
        req.onsuccess = function () { resolve(req.result || []); };
        req.onerror = function () { resolve([]); };
      });
    }).then(function (rows) {
      if (rows && rows.length && !state.switchIds.length) {
        state.switchIds = rows.map(function (r) { return r.id; }).filter(Boolean);
        saveLocalIds(LS_SWITCH, state.switchIds);
        refreshAllUI();
      }
    }).catch(function () {});
  }

  /* ---------- Load Live Daily Scan Data ---------- */
  function loadDailyData() {
    return fetch(DATA_PATH, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (data) {
      state.day = data.day || '';
      var raw = (Array.isArray(data.items) ? data.items : []).concat(Array.isArray(data.top) ? data.top : []);
      var seen = Object.create(null);
      raw.forEach(function (it) {
        if (!it || !it.id || it.niche || !safeUrl(it.url)) return;
        if (seen[it.id]) return;
        seen[it.id] = true;
        state.allApps.push(it);
        state.byId[it.id] = it;
        state.byUrl[it.url] = it;
        state.byTitle[norm(it.title)] = it;
        if (isAuStore(it)) state.auApps.push(it);
      });
      state.auApps.sort(function (a, b) { return (b.score || 0) - (a.score || 0) || (a.value || 999) - (b.value || 999); });
      state.loaded = true;
      state.compareIds = loadLocalIds(LS_COMPARE, 3).filter(function (id) { return !!state.byId[id]; });
      state.switchIds = loadLocalIds(LS_SWITCH, 60).filter(function (id) { return !!state.byId[id]; });
      hydrateSwitchFromIDB();
      return state;
    });
  }

  /* ---------- Compare & Switch List Actions ---------- */
  function toggleCompare(id) {
    if (!state.byId[id]) return;
    var idx = state.compareIds.indexOf(id);
    if (idx >= 0) {
      state.compareIds.splice(idx, 1);
    } else {
      if (state.compareIds.length >= 3) state.compareIds.shift();
      state.compareIds.push(id);
    }
    saveLocalIds(LS_COMPARE, state.compareIds);
    refreshAllUI();
  }

  function toggleSwitch(id) {
    if (!state.byId[id]) return;
    var idx = state.switchIds.indexOf(id);
    if (idx >= 0) state.switchIds.splice(idx, 1);
    else state.switchIds.unshift(id);
    saveLocalIds(LS_SWITCH, state.switchIds);
    syncSwitchToIDB(state.switchIds);
    refreshAllUI();
  }

  function clearCompare() {
    state.compareIds = [];
    saveLocalIds(LS_COMPARE, []);
    refreshAllUI();
  }

  /* ---------- Shared App Card Renderer (100% XSS-safe) ---------- */
  function renderAppCard(app) {
    var inCmp = state.compareIds.indexOf(app.id) >= 0;
    var inSw = state.switchIds.indexOf(app.id) >= 0;
    var au = isAuStore(app);
    var url = safeUrl(app.url);
    var pills = [];
    pills.push(au ? '<span class="af-pill">In Australia’s store</span>' : '<span class="af-pill">Overseas chart</span>');
    pills.push(reviewPill(app));
    if (saysOffline(app)) pills.push('<span class="af-pill">Name says offline</span>');

    var scoreHtml = app.score != null
      ? '<span class="af-score" title="Opportunity score, not a star rating" aria-label="Opportunity score ' + esc(app.score) + ' out of 100"><small>Opportunity</small>' + esc(app.score) + '</span>'
      : '';
    var metaParts = [esc(app.genre || 'App')];
    if (app.value != null && String(app.value).trim() !== '') metaParts.push('Best place #' + esc(app.value));
    metaParts.push(esc(fmtTrend(app.trend)));

    return (
      '<article class="af-card" data-af-id="' + esc(app.id) + '">' +
        '<div class="af-card-top">' +
          '<h3 class="af-card-title">' + esc(app.title) + '</h3>' +
          scoreHtml +
        '</div>' +
        '<div class="af-card-meta">' + metaParts.join(' · ') + '</div>' +
        '<div class="af-pills">' + pills.join('') + '</div>' +
        '<div class="af-card-acts">' +
          '<button type="button" class="af-btn' + (inCmp ? ' on' : '') + '" data-af-cmp="' + esc(app.id) + '" aria-pressed="' + (inCmp ? 'true' : 'false') + '">' + (inCmp ? '✓ Comparing' : '+ Compare') + '</button>' +
          '<button type="button" class="af-btn' + (inSw ? ' on' : '') + '" data-af-sw="' + esc(app.id) + '" aria-pressed="' + (inSw ? 'true' : 'false') + '">' + (inSw ? '★ Saved' : '☆ Save') + '</button>' +
          (url ? '<a class="af-btn store" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + 'Open store ↗' + '</a>' : '') +
        '</div>' +
      '</article>'
    );
  }

  /* ---------- 1. 'No-Trap' Honest Filter Strip ---------- */
  function anyFilterOn() {
    var f = state.filters;
    return !!(f.pay || f.ads || f.offline || f.opp || state.searchQ);
  }

  function getFilteredAuApps() {
    var f = state.filters;
    var q = norm(state.searchQ);
    var list = state.auApps.filter(function (app) {
      if (f.pay && !paywallNotFlagged(app)) return false;
      if (f.ads && !adsNotFlagged(app)) return false;
      if (f.offline && !saysOffline(app)) return false;
      if (f.opp && !isBuildOpportunity(app)) return false;
      if (q) {
        var hay = norm(app.title + ' ' + (app.genre || '') + ' ' + (app.top_complaint || ''));
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    /* Opportunity score rises with complaints, so only the opportunity chip sorts by it */
    if (!f.opp) list.sort(function (a, b) { return (a.value || 999) - (b.value || 999); });
    return list;
  }

  function mountNoTrapStrip() {
    var pg = currentPage();
    if (pg !== 'top' && pg !== 'tonight' && pg !== 'items') return;
    if (document.getElementById('afNoTrapBar')) return;

    var wrap = document.createElement('section');
    wrap.id = 'afNoTrapBar';
    wrap.className = 'af-nt-wrap';
    wrap.setAttribute('aria-label', 'Australian app filters');
    wrap.innerHTML =
      '<div class="af-nt-box">' +
        '<div class="af-nt-head">' +
          '<h2 class="af-nt-title">Filter apps in Australia\u2019s App Store</h2>' +
          '<div class="af-nt-count" id="afNtCount" role="status" aria-live="polite">Loading apps…</div>' +
        '</div>' +
        '<div class="af-nt-row" role="group" aria-label="Filter AU apps">' +
          '<button type="button" class="af-chip" data-nt="opp" aria-pressed="false">Best ideas to build</button>' +
          '<button type="button" class="af-chip" data-nt="pay" aria-pressed="false">Paywall isn’t the main complaint</button>' +
          '<button type="button" class="af-chip" data-nt="ads" aria-pressed="false">Ads aren’t the main complaint</button>' +
          '<button type="button" class="af-chip" data-nt="offline" aria-pressed="false">Name says offline</button>' +
          '<button type="button" class="af-chip af-chip-clear" id="afNtClear" hidden>Clear filters</button>' +
          '<button type="button" class="af-chip af-chip-switch" id="afSwitchOpenBtn">Saved apps (0)</button>' +
        '</div>' +
        '<p class="af-nt-note" id="afNtLegend">Tap a button to filter. We don’t check prices here.</p>' +
        '<div class="af-nt-results" id="afNtResults" hidden></div>' +
      '</div>';

    var sub = document.getElementById('sub');
    var main = document.getElementById('main');
    if (sub && sub.parentNode) sub.parentNode.insertBefore(wrap, sub.nextSibling);
    else if (main && main.parentNode) main.parentNode.insertBefore(wrap, main);

    wrap.addEventListener('click', function (ev) {
      var chip = ev.target.closest && ev.target.closest('button[data-nt]');
      if (chip) {
        var k = chip.getAttribute('data-nt');
        state.filters[k] = !state.filters[k];
        state.limit = pageSize();
        renderNoTrap();
        return;
      }
      if (ev.target.closest && ev.target.closest('#afNtClear')) {
        state.filters = { pay: false, ads: false, offline: false, opp: false };
        state.searchQ = '';
        state.limit = pageSize();
        var s = document.getElementById('search');
        if (s && s.value) { s.value = ''; s.dispatchEvent(new Event('input', { bubbles: true })); }
        renderNoTrap();
        return;
      }
      if (ev.target.closest && ev.target.closest('#afSwitchOpenBtn')) {
        openDialog('switch');
        return;
      }
      if (ev.target.closest && ev.target.closest('#afNtMoreBtn')) {
        state.limit += 12;
        renderNoTrap();
      }
    });

    var searchEl = document.getElementById('search');
    if (searchEl && !searchEl.dataset.afWired) {
      searchEl.dataset.afWired = '1';
      searchEl.addEventListener('input', function () {
        state.searchQ = searchEl.value.trim();
        state.limit = pageSize();
        renderNoTrap();
      });
    }
  }

  function renderNoTrap() {
    var bar = document.getElementById('afNoTrapBar');
    if (!bar || !state.loaded) return;
    var total = state.auApps.length;
    var list = getFilteredAuApps();
    var countEl = document.getElementById('afNtCount');
    if (countEl) countEl.textContent = (anyFilterOn() ? list.length.toLocaleString('en-AU') + ' of ' : '') + total.toLocaleString('en-AU') + ' apps';
    var clearBtn = document.getElementById('afNtClear');
    if (clearBtn) clearBtn.hidden = !anyFilterOn();

    ['pay', 'ads', 'offline', 'opp'].forEach(function (k) {
      var b = bar.querySelector('button[data-nt="' + k + '"]');
      if (b) b.setAttribute('aria-pressed', state.filters[k] ? 'true' : 'false');
    });

    var swBtn = document.getElementById('afSwitchOpenBtn');
    if (swBtn) swBtn.textContent = 'Saved apps (' + state.switchIds.length + ')';

    var legend = document.getElementById('afNtLegend');
    if (legend) {
      var parts = [];
      if (state.filters.opp) parts.push('Popular or climbing apps with one clear complaint a better app could fix. Opportunity score 45 or more, not a star rating');
      if (state.filters.pay) parts.push('Reviews were read and paywalls were not the top complaint. This does not mean free');
      if (state.filters.ads) parts.push('Reviews were read and ads were not the top complaint. This does not mean ad-free');
      if (state.filters.offline) parts.push('The app name says offline or no wifi. Not tested by us');
      legend.classList.toggle('on', parts.length > 0);
      legend.textContent = parts.length
        ? parts.join(' · ') + '.' + (state.day ? ' Scan: ' + niceDay(state.day) + '.' : '')
        : 'Tap a button to filter. We don’t check prices here.' + (state.day ? ' Last scan: ' + niceDay(state.day) + '.' : '');
    }

    var resEl = document.getElementById('afNtResults');
    if (!resEl) return;
    if (!anyFilterOn()) {
      resEl.hidden = true;
      resEl.innerHTML = '';
      return;
    }
    resEl.hidden = false;
    if (!list.length) {
      resEl.innerHTML = '<div class="af-card" style="grid-column:1/-1"><p style="margin:0;font-weight:700">No apps match all of those. Tap Clear filters to start again.</p></div>';
      return;
    }
    var slice = list.slice(0, state.limit || pageSize());
    var html = slice.map(renderAppCard).join('');
    if (list.length > slice.length) {
      html += '<div class="af-nt-more"><button type="button" class="af-btn primary" id="afNtMoreBtn">Show more (' + (list.length - slice.length) + ' remaining)</button></div>';
    }
    resEl.innerHTML = html;
  }

  /* ---------- 2. Hand-picked alternatives inside Ask ---------- */
  function isSameApp(entry, app) {
    if ((entry.self || []).indexOf(app.id) >= 0) return true;
    return (' ' + norm(app.title) + ' ').indexOf(' ' + norm(entry.name) + ' ') === 0;
  }

  /* Only hand-picked apps still in today's scan. No guessing by category. */
  function resolveAltApps(entry) {
    var out = [];
    (entry.ids || []).forEach(function (id) {
      var app = state.byId[id];
      if (app && isAuStore(app) && !isSameApp(entry, app) && out.indexOf(app) < 0) out.push(app);
    });
    return out;
  }

  function hasWords(text, words) {
    return !!words && (' ' + text + ' ').indexOf(' ' + words + ' ') >= 0;
  }

  function findAltMatches(rawQuery) {
    var t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    var idx = Array.isArray(window.AF_ALT_INDEX) ? window.AF_ALT_INDEX : [];
    var q = norm(rawQuery)
      .replace(/\b(free|best|better|cheaper|open source|au|australian)\b/g, ' ')
      .replace(/\b(alternatives?|replacement|instead of|replace|to|for|app|apps)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (q.length < 2) return { matches: [], ms: 0 };

    var scored = [];
    idx.forEach(function (entry) {
      var nName = norm(entry.name);
      var aliases = (entry.aliases || []).map(norm);
      var cat = norm(entry.cat);
      var score = 0;
      if (nName === q) score = 100;
      else if (aliases.indexOf(q) >= 0) score = 95;
      else if (hasWords(q, nName)) score = 85;
      else if (aliases.some(function (a) { return hasWords(q, a); })) score = 78;
      else if (q.length >= 3 && (nName.indexOf(q) === 0 || hasWords(nName, q))) score = 70;
      else if (q.length >= 3 && hasWords(cat, q)) score = 55;
      if (score > 0) scored.push({ entry: entry, score: score });
    });

    scored.sort(function (a, b) { return b.score - a.score; });
    var t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    return {
      matches: scored.slice(0, 3).map(function (x) { return x.entry; }),
      ms: Math.max(0.1, +(t1 - t0).toFixed(1))
    };
  }

  /* ---------- Free instead of paid: the checked list ---------- */
  var TOPICS = ['Video', 'Photos & weather', 'Music', 'Websites & design', 'Business & tradies', 'Notes & meetings', 'Security & files', 'Outdoors & travel', 'Health & learning', 'Money, TV & more'];
  var CHECK = 'Check the price';
  var swapsReady = null, boardReady = null;

  function loadSwaps() {
    if (!swapsReady) {
      swapsReady = fetch('af-swaps.json').then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).then(function (d) {
        var alt = Array.isArray(window.AF_ALT_INDEX) ? window.AF_ALT_INDEX : [];
        d.items.forEach(function (s) {
          s.names = [norm(s.p), norm(s.p.replace(/\(.*?\)/g, ''))];
          (s.p.match(/\((.*?)\)/g) || []).forEach(function (x) { if (norm(x).split(' ').length > 2) s.names.push(norm(x)); });
          alt.forEach(function (e) {
            if ((s.names[1] + ' ').indexOf(norm(e.name) + ' ') === 0) s.names = s.names.concat(norm(e.name), (e.aliases || []).map(norm));
          });
        });
        state.swaps = d;
        return d;
      });
      swapsReady.catch(function () { swapsReady = null; });
    }
    return swapsReady;
  }

  function ensureBoard() {
    if (!boardReady) { boardReady = loadDailyData(); boardReady.catch(function () { boardReady = null; }); }
    return boardReady;
  }

  function cleanQuery(raw) {
    var q = norm(raw);
    var short = q.replace(/\b(is there|a|an|the|free|best|better|cheaper|open source|australian|alternatives?|replacement|instead of|replace|to|for|app|apps)\b/g, ' ').replace(/\s+/g, ' ').trim();
    return { full: q, short: short || q };
  }

  /* Matches the paid app first, then the free app, then the kind of app */
  function findSwaps(raw) {
    if (!state.swaps) return [];
    var c = cleanQuery(raw), q = c.short;
    if (q.length < 2) return [];
    return state.swaps.items.map(function (s) {
      var n = 0, free = norm(s.f), cat = norm(s.c);
      if (s.names.indexOf(q) >= 0 || s.names.indexOf(c.full) >= 0) n = 100;
      else if (s.names.some(function (x) { return x.length > 2 && hasWords(q, x); })) n = 90;
      else if (s.names.some(function (x) { return (' ' + x).indexOf(' ' + q) >= 0; })) n = 80;
      else if (free && (' ' + free).indexOf(' ' + q) >= 0) n = 60;
      else if (q.length > 2 && (' ' + cat).indexOf(' ' + q) >= 0) n = 50;
      return { s: s, n: n };
    }).filter(function (x) { return x.n; }).sort(function (a, b) { return b.n - a.n || a.s.id - b.s.id; }).map(function (x) { return x.s; });
  }

  function siteName(u) {
    var h = u.replace(/^https:\/\/(www\.)?/, '').split('/')[0];
    if (h === 'apps.apple.com') {
      var m = /\/app\/([^/]+)\/id/.exec(u);
      return 'App Store' + (m ? ': ' + decodeURIComponent(m[1]).replace(/-/g, ' ') : '');
    }
    return h;
  }

  function renderSwap(s, open) {
    function row(k, v) { return v ? '<div><dt>' + k + '</dt><dd>' + esc(v) + '</dd></div>' : ''; }
    var hasFree = !!String(s.f || '').trim();
    var shareHref = 'free-apps.html?app=' + encodeURIComponent(s.p);
    var chkDay = niceDay(s.d);
    var chkYear = (s.d && String(s.d).length >= 4) ? String(s.d).slice(0, 4) : '';
    var srcs = Array.isArray(s.src) ? s.src.filter(safeUrl) : [];
    return (
      '<details class="af-swap' + (s.ok ? '' : ' none') + '" data-swap="' + s.id + '"' + (open ? ' open' : '') + '>' +
        '<summary>' +
          '<span class="af-swap-cat">' + esc(s.c) + '</span>' +
          '<span class="af-swap-paid">' + esc(s.p) + '</span>' +
          (s.pr ? '<span class="af-swap-price"><b>Price</b> <span>' + esc(s.pr) + '</span></span>' : '') +
          (s.ok
            ? '<span class="af-swap-free"><b>Free instead</b> <strong>' + esc(s.f) + '</strong></span>'
            : '<span class="af-swap-free no"><strong>No fair free swap</strong>' + (hasFree ? ' <span>Closest free app: ' + esc(s.f) + '</span>' : '') + '</span>') +
          (s.lose ? '<span class="af-swap-lose"><b>What you lose</b> <span' + (s.ls ? ' class="af-full"' : '') + '>' + esc(s.lose) + '</span>' + (s.ls ? '<span class="af-short">' + esc(s.ls) + '</span>' : '') + '</span>' : '') +
          '<span class="af-swap-more" aria-hidden="true"></span>' +
        '</summary>' +
        '<dl>' +
          row(s.ok ? 'What you get free' : 'Why not', s.get) +
          (hasFree ? row('Ads', s.ads === 'Not applicable' ? '' : s.ads) : '') +
          (hasFree ? row('Works offline', s.off === 'Not applicable' ? '' : s.off) : '') +
          (hasFree ? row('Needs an account', s.acc === 'Not applicable' ? '' : s.acc) : '') +
          (hasFree ? row('Works on', Array.isArray(s.on) ? s.on.filter(function (x) { return x && x !== 'Not applicable'; }).join(', ') : '') : '') +
          (chkDay ? '<div><dt>Checked</dt><dd>' + esc(chkDay) + (chkYear ? ' ' + esc(chkYear) : '') + '. Prices can change.</dd></div>' : '') +
          (srcs.length ? '<div><dt>Where we looked</dt><dd class="af-swap-src">' + srcs.map(function (u) {
            return '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(siteName(u)) + '</a>';
          }).join('') + '</dd></div>' : '') +
          '<div class="af-swap-share"><button type="button" class="af-copy-btn" data-copy-swap="' + esc(shareHref) + '">Copy link</button></div>' +
        '</dl>' +
      '</details>'
    );
  }

  /* For apps outside the checked list: similar apps from the daily scan. Prices not checked, and we say so. */
  function similarApps(q) {
    var hit = findAltMatches(q).matches[0], apps = hit ? resolveAltApps(hit) : [];
    if (apps.length) return '<div class="af-alt-banner"><h3>We haven’t checked ' + esc(hit.name) + ' yet</h3><p>These apps do a similar job. We don’t know what they cost, so check the price in the store.</p></div><div class="af-alt-grid">' + apps.map(renderAppCard).join('') + '</div>';
    return '<div class="af-alt-banner"><h3>We haven’t checked “' + esc(q) + '” yet</h3><p>We only list a swap after checking it. Try another name, or look through the full list.</p></div>';
  }

  function renderAltResults(query) {
    var out = document.getElementById('afAltOut');
    if (!out) return;
    var q = String(query || '').trim(), full = !!document.getElementById('afFreeRoot');
    state.altQ = q;
    if (full) return renderFullList(out, q);
    out.hidden = !q;
    if (!q) { out.innerHTML = ''; return; }
    loadSwaps().then(function () {
      if (state.altQ !== q) return;
      var hits = findSwaps(q).slice(0, 3);
      if (hits.length) { out.innerHTML = hits.map(function (s, i) { return renderSwap(s, i === 0); }).join(''); return; }
      return showSimilar(out, q);
    }).catch(function () { out.innerHTML = cantLoadHtml(); });
  }

  function cantLoadHtml() {
    var st = window.AF_STATUS ? window.AF_STATUS.get() : null;
    var isOff = (st && st.state === 'offline') || navigator.onLine === false;
    if (isOff) {
      return '<div class="af-alt-banner"><h3>You’re offline</h3><p>The swap list is not saved on this device yet. Connect and try again.</p></div>';
    }
    var isInc = (window.AF_NET && window.AF_NET.errorKind === 'incomplete') || (st && st.errorKind === 'incomplete');
    return '<div class="af-alt-banner"><h3>The list didn’t load</h3><p>' +
      (isInc ? 'Today’s list came back incomplete. Try again shortly.' : 'The server returned an error. Try again shortly.') +
      '</p></div>';
  }

  function showSimilar(out, q) {
    return ensureBoard().catch(function () {}).then(function () {
      if (state.altQ === q) out.innerHTML = q.length < 2 ? '' : similarApps(q);
    });
  }

  function syncFreeUrl(q, t) {
    if (!document.getElementById('afFreeRoot') || !window.history || !window.history.replaceState) return;
    try {
      var u = new URL(location.href);
      if (q) u.searchParams.set('app', q); else u.searchParams.delete('app');
      if (t !== null && t !== undefined) u.searchParams.set('topic', String(t)); else u.searchParams.delete('topic');
      var next = u.pathname + (u.search ? u.search : '') + (u.hash || '');
      if (next !== location.pathname + location.search + location.hash) history.replaceState(null, '', next);
    } catch (_) {}
  }

  function renderFullList(out, q) {
    var d = state.swaps, t = state.topic, key = q + '|' + t;
    syncFreeUrl(q, t);
    /* Browsing: apps with a price we could confirm come first */
    var list = q ? findSwaps(q) : d.items.filter(function (s) { return s.pr !== CHECK; }).concat(d.items.filter(function (s) { return s.pr === CHECK; }));
    if (state.listKey !== key) { state.listKey = key; state.shown = window.innerWidth <= 700 ? 10 : 24; }
    if (t === 'none') list = list.filter(function (s) { return !s.ok; });
    else if (t != null) list = list.filter(function (s) { return s.t === t; });
    var count = document.getElementById('afSwapCount');
    var listChk = niceDay(d.checked);
    count.textContent = (q || t != null ? list.length + (list.length === 1 ? ' app' : ' apps') : 'All ' + list.length + ' apps') + (listChk ? '. Checked ' + listChk + ' ' + String(d.checked).slice(0, 4) : '') + '.';
    if (!list.length) {
      if (q && t != null && findSwaps(q).length) { out.innerHTML = '<div class="af-alt-banner"><h3>Nothing in this group</h3><p>Tap All to search the whole list.</p></div>'; return; }
      showSimilar(out, q);
      return;
    }
    out.innerHTML = '<div class="af-swap-grid">' + list.slice(0, state.shown).map(function (s) { return renderSwap(s, list.length === 1); }).join('') + '</div>' +
      (list.length > state.shown ? '<div class="af-nt-more"><button type="button" class="af-teaser-go" id="afSwapMore">Show more (' + (list.length - state.shown) + ' left)</button></div>' : '');
  }

  function finderHtml(full) {
    var quick = ['Canva', 'Microsoft 365', 'Photoshop', 'Audible', 'YNAB', 'Strava', 'Duolingo', 'Xero', 'Netflix'];
    return (
      (full ? '<h2 id="afAltHeading" class="af-vh">Find a swap</h2>' :
        '<div class="af-alt-head"><h2 id="afAltHeading">Free instead of paid</h2></div>' +
        '<p class="af-alt-sub">Type an app you pay for. We show the free one that does the job, and what you lose.</p>') +
      '<form class="af-alt-form" id="afAltForm">' +
        '<input type="search" id="afAltInput" aria-label="App you pay for" placeholder="e.g. Canva" autocomplete="off">' +
        '<button type="submit">Find a free swap</button>' +
      '</form>' +
      '<div class="af-alt-quick" role="group" aria-label="' + (full ? 'Kind of app' : 'Popular apps') + '">' +
        (full
          ? [[null, 'All'], ['none', 'No fair free swap']].concat(TOPICS.map(function (x, i) { return [i, x]; })).map(function (x) {
            return '<button type="button" class="af-alt-qbtn" data-topic="' + esc(x[0] === null ? '' : x[0]) + '" aria-pressed="' + (x[0] === null) + '">' + esc(x[1]) + '</button>';
          }).join('')
          : quick.map(function (n) { return '<button type="button" class="af-alt-qbtn" data-alt-q="' + n + '">' + n + '</button>'; }).join('')) +
      '</div>' +
      (full ? '<p class="af-swap-count" id="afSwapCount" role="status"></p>' : '') +
      '<div class="af-alt-out" id="afAltOut"' + (full ? '' : ' hidden aria-live="polite"') + '></div>' +
      (full ? '' : '<p class="af-alt-all"><a href="free-apps.html">See every app we checked</a></p>')
    );
  }

  function wireFinder(box, full) {
    var input = document.getElementById('afAltInput'), timer = null;
    document.getElementById('afAltForm').addEventListener('submit', function (ev) { ev.preventDefault(); clearTimeout(timer); renderAltResults(input.value); });
    input.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { renderAltResults(input.value); }, 120); });
    box.addEventListener('click', function (ev) {
      if (ev.target.id === 'afSwapMore') {
        var from = state.shown;
        state.shown += 24;
        renderAltResults(input.value);
        var next = box.querySelectorAll('.af-swap summary')[from];
        if (next) next.focus({ preventScroll: true });
        return;
      }
      var cp = ev.target.closest && ev.target.closest('button[data-copy-swap]');
      if (cp) {
        var fullUrl = new URL(cp.getAttribute('data-copy-swap'), location.href).href;
        var done = function () { cp.textContent = 'Link copied'; setTimeout(function () { cp.textContent = 'Copy link'; }, 1800); };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(fullUrl).then(done).catch(done);
        } else { done(); }
        return;
      }
      var b = ev.target.closest && ev.target.closest('.af-alt-qbtn');
      if (!b) return;
      if (full) {
        var t = b.getAttribute('data-topic');
        state.topic = t === '' ? null : t === 'none' ? 'none' : Number(t);
        [].forEach.call(box.querySelectorAll('.af-alt-qbtn'), function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      } else input.value = b.getAttribute('data-alt-q');
      renderAltResults(input.value);
    });
    return input;
  }

  function mountFreePage() {
    var root = document.getElementById('afFreeRoot');
    root.innerHTML = '<p class="af-swap-count">Loading the list…</p>';
    if (window.AF_STATUS && window.AF_STATUS.ensure) window.AF_STATUS.ensure();
    return loadSwaps().then(function () {
      var sp = new URLSearchParams(location.search);
      var tParam = sp.get('topic');
      state.topic = tParam === 'none' ? 'none' : (tParam !== null && tParam !== '' && isFinite(Number(tParam)) ? Number(tParam) : null);
      root.innerHTML = '<section class="af-alt-panel af-free" aria-labelledby="afAltHeading">' + finderHtml(true) + '</section>';
      var input = wireFinder(root, true);
      if (state.topic !== null) {
        [].forEach.call(root.querySelectorAll('.af-alt-qbtn'), function (x) {
          x.setAttribute('aria-pressed', x.getAttribute('data-topic') === String(state.topic) ? 'true' : 'false');
        });
      }
      input.value = sp.get('app') || '';
      renderAltResults(input.value);
    }).catch(function () {
      var st = window.AF_STATUS ? window.AF_STATUS.get() : null;
      var isOff = (st && st.state === 'offline') || navigator.onLine === false;
      var isInc = !isOff && ((window.AF_NET && window.AF_NET.errorKind === 'incomplete') || (st && st.errorKind === 'incomplete'));
      var title = isOff ? 'You’re offline' : 'The list didn’t load';
      var body = isOff
        ? 'No saved copy is on this device yet. Connect to the internet and open this page once. After that it works offline.'
        : (isInc
          ? 'Today’s list came back incomplete, so it could not be shown. Try again shortly.'
          : 'The server returned an error, so the list could not load. Try again shortly.');
      root.innerHTML = '<div class="af-note"><h2>' + title + '</h2><p>' + body + '</p><button type="button" onclick="location.reload()">Try again</button></div>';
    });
  }

  function mountHomeTeaser() {
    var hero = document.getElementById('hero'), pg = currentPage(), old = document.getElementById('afFreeTeaser');
    if (pg !== 'top' && pg !== 'tonight') { if (old) old.remove(); return; }
    if (old || !hero) return;
    var el = document.createElement('section');
    el.id = 'afFreeTeaser';
    el.className = 'af-teaser';
    el.setAttribute('aria-labelledby', 'afTeaserH');
    el.innerHTML = '<div><h2 id="afTeaserH">Free instead of paid</h2><p>Paying for an app? See the free one that does the job, and what you lose.</p><a class="af-teaser-go" href="free-apps.html">See every swap</a></div><div class="af-teaser-list"></div>';
    hero.parentNode.insertBefore(el, hero.nextSibling);
    loadSwaps().then(function (d) {
      var good = d.items.filter(function (s) { return s.ok; }).length;
      el.querySelector('p').textContent = 'We checked ' + d.items.length + ' paid apps. ' + good + ' have a fair free swap. For the other ' + (d.items.length - good) + ', we say there isn’t one.';
      el.querySelector('.af-teaser-list').innerHTML = [31, 48, 30, 94].map(function (id) {
        var s = d.items.filter(function (x) { return x.id === id; })[0];
        return s ? '<a href="free-apps.html?app=' + encodeURIComponent(s.p) + '"><span>' + esc(s.p) + '</span><b>' + (s.ok ? esc(s.f) : 'No fair free swap') + '</b></a>' : '';
      }).join('');
    }).catch(function () {});
  }

  function mountAskAlternatives() {
    if (currentPage() !== 'ask' || document.getElementById('afAltBox')) return;
    var askPanel = document.querySelector('#main .panel.ask');
    if (!askPanel) return;
    var box = document.createElement('section');
    box.id = 'afAltBox';
    box.className = 'af-alt-panel';
    box.setAttribute('aria-labelledby', 'afAltHeading');
    box.innerHTML = finderHtml(false);
    askPanel.insertAdjacentElement('afterend', box);
    var input = wireFinder(box, false);
    /* The page redraws itself when the scan arrives. Put back what was being looked up. */
    if (state.altQ) { input.value = state.altQ; renderAltResults(state.altQ); }

    /* Typing a paid app into the main Ask box also fills in its swap */
    var form = document.getElementById('askform'), askQ = document.getElementById('askq');
    if (form && askQ && !form.dataset.afAltHooked) {
      form.dataset.afAltHooked = '1';
      form.addEventListener('submit', function () {
        var val = askQ.value.trim();
        loadSwaps().then(function () {
          var c = cleanQuery(val);
          if (!state.swaps.items.some(function (s) { return s.names.some(function (x) { return x.length > 2 && (x === c.short || hasWords(c.full, x)); }); })) return;
          var now = document.getElementById('afAltInput');
          if (now) { now.value = val; renderAltResults(val); }
        }).catch(function () {});
      });
    }
  }

  /* ---------- 3. Side-by-Side 2-to-3 App Comparison Tray + <dialog> + 'My Switch List' ---------- */
  function mountCompareTrayAndDialog() {
    if (!document.getElementById('afCompareTray')) {
      var tray = document.createElement('aside');
      tray.id = 'afCompareTray';
      tray.className = 'af-tray empty';
      tray.hidden = true;
      tray.setAttribute('aria-label', 'App comparison tray');
      document.body.appendChild(tray);

      tray.addEventListener('click', function (ev) {
        var rm = ev.target.closest && ev.target.closest('button[data-tray-rm]');
        if (rm) { toggleCompare(rm.getAttribute('data-tray-rm')); return; }
        if (ev.target.closest && ev.target.closest('#afTrayGo')) { openDialog('compare'); return; }
        if (ev.target.closest && ev.target.closest('#afTraySwitch')) { openDialog('switch'); return; }
        if (ev.target.closest && ev.target.closest('#afTrayClear')) { clearCompare(); return; }
      });
    }

    if (!document.getElementById('afCompareDialog')) {
      var dlg = document.createElement('dialog');
      dlg.id = 'afCompareDialog';
      dlg.className = 'af-dlg';
      dlg.setAttribute('aria-label', 'Compare apps and saved apps');
      dlg.innerHTML =
        '<div class="af-dlg-head">' +
          '<div class="af-dlg-tabs" role="tablist">' +
            '<button type="button" class="af-dlg-tab" role="tab" id="afTabCmp" data-af-tab="compare" aria-selected="true">Compare (0/3)</button>' +
            '<button type="button" class="af-dlg-tab" role="tab" id="afTabSw" data-af-tab="switch" aria-selected="false">Saved apps (0)</button>' +
          '</div>' +
          '<button type="button" class="af-dlg-close" id="afDlgClose">Close</button>' +
        '</div>' +
        '<div class="af-dlg-body" id="afDlgBody"></div>';
      document.body.appendChild(dlg);

      dlg.addEventListener('click', function (ev) {
        if (ev.target === dlg) { dlg.close(); return; }
        if (ev.target.closest && ev.target.closest('#afDlgClose')) { dlg.close(); return; }
        var tab = ev.target.closest && ev.target.closest('button[data-af-tab]');
        if (tab) {
          state.activeTab = tab.getAttribute('data-af-tab');
          renderDialogBody();
          return;
        }
      });
    }
  }

  function syncTrayHeight() {
    var tray = document.getElementById('afCompareTray');
    if (!tray || tray.hidden || tray.classList.contains('empty')) {
      document.documentElement.removeAttribute('data-af-tray');
      document.documentElement.style.removeProperty('--af-tray-h');
      return;
    }
    document.documentElement.setAttribute('data-af-tray', 'open');
    var measure = function () {
      if (!tray || tray.hidden) return;
      var h = Math.ceil(tray.getBoundingClientRect().height);
      if (h > 0) document.documentElement.style.setProperty('--af-tray-h', h + 'px');
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(measure);
    else measure();
  }

  function renderTray() {
    var tray = document.getElementById('afCompareTray');
    if (!tray) return;
    var apps = state.compareIds.map(function (id) { return state.byId[id]; }).filter(Boolean);
    if (!apps.length) {
      tray.hidden = true;
      tray.classList.add('empty');
      tray.innerHTML = '';
      syncTrayHeight();
      return;
    }
    tray.hidden = false;
    tray.classList.remove('empty');
    tray.innerHTML =
      '<div class="af-tray-items">' +
        apps.map(function (a) {
          return '<span class="af-tray-chip"><span>' + esc(a.title) + '</span><button type="button" data-tray-rm="' + esc(a.id) + '" aria-label="Remove ' + esc(a.title) + '">×</button></span>';
        }).join('') +
      '</div>' +
      '<div class="af-tray-acts">' +
        '<button type="button" class="af-tray-btn go" id="afTrayGo"' + (apps.length < 2 ? ' disabled' : '') + '>' + (apps.length < 2 ? 'Pick 1 more to compare' : 'Compare now (' + apps.length + ')') + '</button>' +
        '<button type="button" class="af-tray-btn" id="afTraySwitch">Saved (' + state.switchIds.length + ')</button>' +
        '<button type="button" class="af-tray-btn" id="afTrayClear">Clear</button>' +
      '</div>';
    syncTrayHeight();
  }
  window.addEventListener('resize', syncTrayHeight);

  function openDialog(tab) {
    var dlg = document.getElementById('afCompareDialog');
    if (!dlg) return;
    state.activeTab = tab || 'compare';
    renderDialogBody();
    if (!dlg.open) {
      if (typeof dlg.showModal === 'function') dlg.showModal();
      else dlg.setAttribute('open', '');
    }
  }

  function renderDialogBody() {
    var dlg = document.getElementById('afCompareDialog');
    var body = document.getElementById('afDlgBody');
    if (!dlg || !body) return;
    var tabCmp = document.getElementById('afTabCmp');
    var tabSw = document.getElementById('afTabSw');
    if (tabCmp) {
      tabCmp.textContent = 'Compare (' + state.compareIds.length + '/3)';
      tabCmp.setAttribute('aria-selected', state.activeTab === 'compare' ? 'true' : 'false');
    }
    if (tabSw) {
      tabSw.textContent = 'Saved apps (' + state.switchIds.length + ')';
      tabSw.setAttribute('aria-selected', state.activeTab === 'switch' ? 'true' : 'false');
    }

    if (state.activeTab === 'switch') {
      var saved = state.switchIds.map(function (id) { return state.byId[id]; }).filter(Boolean);
      var noteHtml =
        '<div class="af-sw-note">' +
          '<span><strong>Saved on this device.</strong> No account needed.</span>' +
          (saved.length >= 2 ? '<button type="button" class="af-btn primary" id="afSwCmpTop">Compare top ' + Math.min(3, saved.length) + '</button>' : '') +
        '</div>';
      if (!saved.length) {
        body.innerHTML = noteHtml + '<p style="margin:12px 0;color:#33427A;font-weight:600">No apps saved yet. Tap “☆ Save” on any app to keep it here.</p>';
        return;
      }
      body.innerHTML = noteHtml + '<div class="af-sw-list">' + saved.map(function (a) {
        var inCmp = state.compareIds.indexOf(a.id) >= 0;
        var url = safeUrl(a.url);
        var parts = [];
        if (a.score != null) parts.push('Opportunity score ' + esc(a.score) + '/100');
        parts.push(esc(a.genre || 'App'));
        parts.push(isAuStore(a) ? 'In Australia’s store' : 'Overseas chart');
        parts.push(reviewInfo(a).read ? (a.top_complaint ? 'Top complaint: ' + esc(a.top_complaint) : 'No complaint stood out') : 'Not enough reviews yet');
        return (
          '<div class="af-sw-item" data-sw-row="' + esc(a.id) + '">' +
            '<div class="af-sw-info">' +
              '<h4>' + esc(a.title) + '</h4>' +
              '<p>' + parts.join(' · ') + '</p>' +
            '</div>' +
            '<div style="display:flex;flex-wrap:wrap;gap:6px">' +
              '<button type="button" class="af-btn' + (inCmp ? ' on' : '') + '" data-af-cmp="' + esc(a.id) + '">' + (inCmp ? '✓ Comparing' : '+ Compare') + '</button>' +
              (url ? '<a class="af-btn store" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">Store ↗</a>' : '') +
              '<button type="button" class="af-btn" data-af-sw="' + esc(a.id) + '">Remove</button>' +
            '</div>' +
          '</div>'
        );
      }).join('') + '</div>';
      return;
    }

    var apps = state.compareIds.map(function (id) { return state.byId[id]; }).filter(Boolean);
    if (apps.length < 2) {
      body.innerHTML = '<p style="margin:8px 0;font-weight:700;color:#33427A">Pick 2 or 3 apps using any “+ Compare” button to see them side by side.</p>';
      return;
    }

    function row(label, fn) {
      return '<tr><th scope="row">' + esc(label) + '</th>' + apps.map(function (a) { return '<td>' + fn(a) + '</td>'; }).join('') + '</tr>';
    }

    body.innerHTML =
      '<p class="af-cmp-hint">Swipe sideways to see all ' + apps.length + ' apps →</p>' +
      '<div class="af-cmp-scroll">' +
        '<table class="af-cmp-table">' +
          '<thead><tr><td></td>' +
            apps.map(function (a) {
              return '<th>' + esc(a.title) + '<div style="font-weight:600;font-size:12px;color:#33427A;margin-top:2px">' + esc(a.genre || 'App') + '</div></th>';
            }).join('') +
          '</tr></thead>' +
          '<tbody>' +
            row('Opportunity score', function (a) { return a.score != null ? '<span class="af-cmp-score">' + esc(a.score) + '</span> <span style="color:#33427A;font-size:12.5px">/ 100</span>' : '—'; }) +
            row('Store', function (a) { return isAuStore(a) ? '<span class="af-pill">In Australia’s store</span>' : '<span class="af-pill">Overseas chart</span>'; }) +
            row('Paywall', function (a) { return signalCell(a, isPaywallTop); }) +
            row('Ads', function (a) { return signalCell(a, isAdsTop); }) +
            row('Offline', function (a) { return saysOffline(a) ? 'Name says offline (not tested)' : 'Not known'; }) +
            row('Best chart place', function (a) { if (!a.value) return '—'; var c = Number(a.countries) || 1; return '#' + esc(a.value) + ' across ' + esc(c) + (c === 1 ? ' country' : ' countries'); }) +
            row('This week', function (a) { return esc(fmtTrend(a.trend)); }) +
            row('Top complaint', function (a) { return reviewPill(a); }) +
            row('', function (a) {
              var inSw = state.switchIds.indexOf(a.id) >= 0;
              var url = safeUrl(a.url);
              return (
                '<div style="display:flex;flex-wrap:wrap;gap:6px">' +
                  (url ? '<a class="af-btn store" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">Open store ↗</a>' : '') +
                  '<button type="button" class="af-btn' + (inSw ? ' on' : '') + '" data-af-sw="' + esc(a.id) + '">' + (inSw ? '★ Saved' : '☆ Save') + '</button>' +
                  '<button type="button" class="af-btn" data-af-cmp="' + esc(a.id) + '">Remove</button>' +
                '</div>'
              );
            }) +
          '</tbody>' +
        '</table>' +
      '</div>';
  }

  /* ---------- Inject '+ Compare' buttons into native Home & All Apps DOM ---------- */
  function enhanceNativeCards() {
    if (!state.loaded) return;

    /* Home Worth-a-Look mini cards */
    [].forEach.call(document.querySelectorAll('#main .minis > a.mini'), function (a) {
      if (a.parentElement && a.parentElement.classList.contains('af-mini-wrap')) return;
      var href = a.getAttribute('href') || '';
      var app = state.byUrl[href];
      if (!app) {
        var b = a.querySelector('b');
        if (b) app = state.byTitle[norm(b.textContent)];
      }
      if (!app) return;
      var wrap = document.createElement('div');
      wrap.className = 'af-mini-wrap';
      a.parentNode.insertBefore(wrap, a);
      wrap.appendChild(a);
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'af-inline-cmp' + (state.compareIds.indexOf(app.id) >= 0 ? ' on' : '');
      btn.setAttribute('data-af-cmp', app.id);
      btn.textContent = state.compareIds.indexOf(app.id) >= 0 ? '✓ Comparing' : '+ Compare';
      wrap.appendChild(btn);
    });

    /* All Apps table rows */
    [].forEach.call(document.querySelectorAll('#main .panel.fit table tbody tr'), function (tr) {
      var firstTd = tr.querySelector('td');
      if (!firstTd || tr.querySelector('.af-inline-cmp')) return;
      var link = firstTd.querySelector('a[href]');
      if (!link) return;
      var app = state.byUrl[link.getAttribute('href')] || state.byTitle[norm(link.textContent)];
      if (!app) return;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'af-inline-cmp' + (state.compareIds.indexOf(app.id) >= 0 ? ' on' : '');
      btn.setAttribute('data-af-cmp', app.id);
      btn.textContent = state.compareIds.indexOf(app.id) >= 0 ? '✓ Comparing' : '+ Compare';
      firstTd.classList.add('af-hascmp');
      firstTd.appendChild(btn);
    });
  }

  function syncButtonStates() {
    [].forEach.call(document.querySelectorAll('[data-af-cmp]'), function (btn) {
      var id = btn.getAttribute('data-af-cmp');
      var on = state.compareIds.indexOf(id) >= 0;
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (!btn.closest('#afCompareDialog')) {
        btn.textContent = on ? '✓ Comparing' : '+ Compare';
      }
    });
    [].forEach.call(document.querySelectorAll('[data-af-sw]'), function (btn) {
      var id = btn.getAttribute('data-af-sw');
      var on = state.switchIds.indexOf(id) >= 0;
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (!btn.closest('#afCompareDialog')) {
        btn.textContent = on ? '★ Saved' : '☆ Save';
      }
    });
  }

  function refreshAllUI() {
    renderTray();
    renderNoTrap();
    syncButtonStates();
    var dlg = document.getElementById('afCompareDialog');
    if (dlg && dlg.open) renderDialogBody();
    var swBtn = document.getElementById('afSwitchOpenBtn');
    if (swBtn) swBtn.textContent = 'Saved apps (' + state.switchIds.length + ')';
  }

  /* Global delegated click handler for + Compare / ☆ Save / Compare Top Switch List */
  document.addEventListener('click', function (ev) {
    var cmpBtn = ev.target.closest && ev.target.closest('[data-af-cmp]');
    if (cmpBtn) {
      ev.preventDefault();
      ev.stopPropagation();
      toggleCompare(cmpBtn.getAttribute('data-af-cmp'));
      return;
    }
    var swBtn = ev.target.closest && ev.target.closest('[data-af-sw]');
    if (swBtn) {
      ev.preventDefault();
      ev.stopPropagation();
      toggleSwitch(swBtn.getAttribute('data-af-sw'));
      return;
    }
    if (ev.target.closest && ev.target.closest('#afSwCmpTop')) {
      state.compareIds = state.switchIds.slice(0, 3);
      saveLocalIds(LS_COMPARE, state.compareIds);
      state.activeTab = 'compare';
      refreshAllUI();
      return;
    }
  });

  function mountForCurrentPage() {
    mountCompareTrayAndDialog();
    mountHomeTeaser();
    mountNoTrapStrip();
    mountAskAlternatives();
    enhanceNativeCards();
    refreshAllUI();
  }

  function boot() {
    if (document.getElementById('afFreeRoot')) { mountCompareTrayAndDialog(); mountFreePage(); return; }
    if (document.documentElement.getAttribute('data-view') === 'getapp') return;
    var main = document.getElementById('main');
    if (main && typeof MutationObserver !== 'undefined') {
      new MutationObserver(function () {
        mountAskAlternatives();
        enhanceNativeCards();
      }).observe(main, { childList: true, subtree: true });
    }
    mountHomeTeaser();
    mountAskAlternatives();
    ensureBoard().then(function () {
      mountForCurrentPage();
      window.addEventListener('hashchange', function () {
        var oldBar = document.getElementById('afNoTrapBar');
        if (oldBar) oldBar.remove();
        setTimeout(mountForCurrentPage, 120);
      });
    }).catch(function () {});
  }

  /* Expose tiny read-only diagnostics hook for verification */
  window.AF_WAVE14G = {
    getState: function () {
      return {
        auCount: state.auApps.length,
        allCount: state.allApps.length,
        compareCount: state.compareIds.length,
        switchCount: state.switchIds.length,
        lastAltMs: state.lastAltMs
      };
    },
    openSwitchList: function () { openDialog('switch'); },
    openCompare: function () { openDialog('compare'); }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else setTimeout(boot, 0);
})();

/* ---------- Unified status, plain words, health check, and Design options across ALL 6 pages ---------- */
(function () {
  'use strict';
  var PAGES = [['index.html', 'Top picks', 'tonight'], ['my-apps.html', 'My apps', 'mine'], ['ask.html', 'Ask', 'ask'], ['all-apps.html', 'All apps', 'items'], ['free-apps.html', 'Free apps', 'free']];
  var net = window.AF_NET || {};
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var isFree = !!document.getElementById('afFreeRoot');
  var isGetApp = document.documentElement.getAttribute('data-view') === 'getapp';

  function all(sel, fn) { [].forEach.call(document.querySelectorAll(sel), fn); }
  function put(el, text) { if (el && el.textContent !== text) el.textContent = text; }
  function big(t) { var m = /([\d,.]+)%/.exec(t); return !!m && Number(m[1].replace(/,/g, '')) >= 100; }
  function swapText(el, from, to) { if (el && el.children.length === 0 && from.test(el.textContent)) el.textContent = el.textContent.replace(from, to); }
  function page() { return location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] || document.documentElement.getAttribute('data-view') || 'tonight'; }

  function nav() {
    if (isFree || isGetApp) return;
    var n = document.getElementById('nav');
    if (!n) return;
    if ((net.missing || !n.children.length) && !n.querySelector('[data-af]')) {
      var here = page();
      n.innerHTML = PAGES.map(function (p) { return '<a data-af href="' + p[0] + '"' + (p[2] === here ? ' aria-current="page"' : '') + '>' + p[1] + '</a>'; }).join('');
    } else if (n.children.length && !n.querySelector('a[href="free-apps.html"]')) {
      var a = document.createElement('a');
      a.href = 'free-apps.html';
      a.textContent = 'Free apps';
      n.appendChild(a);
    }
  }

  function hero() {
    var h = document.getElementById('hero');
    if (!h) return;
    all('#hero .score', function (s) {
      put(s.querySelector('small'), 'Opportunity score');
      if (s.title !== 'How good a chance this is to build something better. Not a rating of the app.') s.title = 'How good a chance this is to build something better. Not a rating of the app.';
    });
    var ghost = h.querySelector('.cta .ghost');
    if (ghost && ghost.getAttribute('href') !== 'free-apps.html') { ghost.href = 'free-apps.html'; ghost.textContent = 'Free instead of paid'; }
    var up = h.querySelector('h1 span');
    if (up && /^Up /.test(up.textContent) && big(up.textContent)) up.textContent = 'Climbing fast.';
    var who = h.querySelector('.who small');
    if (who && big(who.textContent)) swapText(who, /Up [\d,.]+%/, 'Climbing fast');
    swapText(h.querySelector('.hnum'), /(\d)\.0%/, '$1%');
    all('#hero .op li', function (li) {
      if (big(li.textContent)) swapText(li, /Chart points up [\d,.]+%/, 'Climbing fast');
      swapText(li, /(\d)\.0%/, '$1%');
    });
  }

  function runHealth() {
    var st = window.AF_STATUS ? window.AF_STATUS.get() : null;
    if (!st || !st.isFault) return;
    all('details.runbox > summary span, .today .tgrid b, .today .tgrid small, .today .tgrid div', function (el) {
      if (el.children.length === 0) {
        if (/all worked/i.test(el.textContent)) el.textContent = el.textContent.replace(/all worked/gi, 'finished with a warning');
        if (/\b\d+\s+of\s+\d+\s+steps worked\b/i.test(el.textContent)) el.textContent = el.textContent.replace(/steps worked/gi, 'steps ran · health check flagged a warning');
      }
    });
  }

  function lists() {
    all('#main .mini small', function (s) {
      if (!/in the charts/.test(s.textContent) || !big(s.textContent)) return;
      s.textContent = s.textContent.replace(/up [\d,.]+% in the charts/, 'climbing fast');
    });
    all('#main .sechead p', function (p) { swapText(p, /^Climbing fast, no clear complaint yet$/, 'Climbing fast, no clear complaint yet. The number is the opportunity score.'); });
    all('.keyline b', function (b) { if (b.textContent === 'Score') b.textContent = 'Opportunity score'; });
    all('#main th a[data-sort="score"]', function (a) { if (window.innerWidth > 700) put(a, 'Opportunity score'); });
    var cols = document.querySelectorAll('#main table tr:first-child th'), at = -1;
    [].forEach.call(cols, function (th, i) { if (th.querySelector('[data-sort="trend"]')) at = i; });
    if (at >= 0) all('#main tbody tr td:nth-child(' + (at + 1) + ')', function (td) { if (!/^-/.test(td.textContent) && big(td.textContent)) td.textContent = 'More than doubled'; });
    all('#main tr.dt dl > div', function (d) { var dd = d.querySelector('dd'); if (/^7-day/.test(d.textContent) && !/^-/.test(dd.textContent) && big(dd.textContent)) dd.textContent = 'More than doubled'; });
    /* phones: Compare lives inside the opened row, so the list stays short */
    all('#main tr.dt', function (tr) {
      var b = tr.previousElementSibling && tr.previousElementSibling.querySelector('.af-inline-cmp'), cell = tr.querySelector('td');
      if (b && cell && !cell.querySelector('.af-inline-cmp')) { var c = b.cloneNode(true); cell.appendChild(c); }
    });
  }

  /* Clean missing size, version, or middot fragments on install buttons and card details */
  function cleanInstallMeta(raw) {
    return String(raw || '')
      .split('·')
      .map(function (seg) { return seg.trim(); })
      .filter(function (seg) {
        if (!seg) return false;
        if (/^(?:(?:null|undefined|NaN|0(?:\.0+)?)\s*)?MB$/i.test(seg)) return false;
        if (/^v(?:ersion)?\s*(?:null|undefined|NaN)?$/i.test(seg)) return false;
        if (/^(?:null|undefined|NaN)$/i.test(seg)) return false;
        return true;
      })
      .join(' · ');
  }

  /* My apps wording, coming-soon status, & missing size/version hygiene */
  function mine() {
    if (page() !== 'mine') return;
    var help = document.querySelector('#sub .help');
    if (help) swapText(help.querySelector('span'), /you have made/, 'we have made');
    all('#main .mtiles small', function (s) { swapText(s, /^release tests passed: 0$/, 'none has passed its release test yet'); });
    all('#main .mbtn small', function (s) {
      var cleaned = cleanInstallMeta(s.textContent);
      if (!cleaned) s.remove();
      else if (s.textContent !== cleaned) s.textContent = cleaned;
    });
    all('#main .mt .chip', function (c) {
      var cleaned = cleanInstallMeta(c.textContent);
      if (!cleaned) c.remove();
      else if (c.textContent !== cleaned) c.textContent = cleaned;
    });
    all('#main .mcard details li.muted', function (li) {
      var cleaned = cleanInstallMeta(li.textContent);
      if (!cleaned) li.remove();
      else if (li.textContent !== cleaned) li.textContent = cleaned;
    });
    all('#main .mcard', function (card) {
      var h = card.querySelector('h3, h4');
      if (!h) return;
      var title = h.textContent.trim();
      var isAppFinder = /App Finder \(phone app\)/i.test(title);
      var isBargain = /^Bargain Finder$/i.test(title);
      if ((isAppFinder || isBargain) && !card.querySelector('.mbtn[href*=".apk"], .mbtn[download]')) {
        var label = isBargain ? 'Not available yet' : 'Coming back soon';
        [].forEach.call(card.querySelectorAll('span, div, p'), function (el) {
          if (el.children.length === 0 && /^No public download$/i.test(el.textContent.trim())) {
            el.textContent = label;
          }
        });
      }
      if (isBargain) {
        [].forEach.call(card.querySelectorAll('a'), function (a) {
          if (a.children.length === 0 && /^Play in browser$/i.test(a.textContent.trim())) {
            a.textContent = 'Open in browser';
          }
        });
      }
    });
    var off = isOfflineNow();
    all('#main .mcard a.mbtn', function (a) {
      a.classList.toggle('af-mbtn-offline', off);
      if (off) {
        if (a.getAttribute('aria-disabled') !== 'true') a.setAttribute('aria-disabled', 'true');
      } else {
        if (a.hasAttribute('aria-disabled')) a.removeAttribute('aria-disabled');
      }
    });
    if (!off) {
      all('#main .mcard .af-mbtn-offnote', function (n) { n.remove(); });
    }
  }

  function isOfflineNow() {
    var st = window.AF_STATUS ? window.AF_STATUS.get() : null;
    return navigator.onLine === false || (!!net.offline && !net.back) || (!!st && st.state === 'offline' && !net.back);
  }

  function syncDesignState() {
    var pn = document.getElementById('designpanel');
    var open = !!(pn && !pn.hidden);
    if (open) {
      if (document.documentElement.getAttribute('data-af-design') !== 'open') {
        document.documentElement.setAttribute('data-af-design', 'open');
      }
    } else if (document.documentElement.hasAttribute('data-af-design')) {
      document.documentElement.removeAttribute('data-af-design');
    }
  }

  /* Android phone Back button / Escape helper: closes top-most open dialog or panel and returns true, else false */
  window.afHandleBack = function () {
    var openDlgs = document.querySelectorAll('dialog[open]');
    if (openDlgs.length) {
      var topDlg = openDlgs[openDlgs.length - 1];
      if (typeof topDlg.close === 'function') topDlg.close();
      else topDlg.removeAttribute('open');
      return true;
    }
    var pn = document.getElementById('designpanel');
    if (pn && !pn.hidden) {
      pn.hidden = true;
      var dbtn = document.getElementById('design');
      if (dbtn) {
        dbtn.setAttribute('aria-expanded', 'false');
        if (pn.contains(document.activeElement)) {
          try { dbtn.focus({ preventScroll: true }); } catch (_) { dbtn.focus(); }
        }
      }
      syncDesignState();
      return true;
    }
    var topHdr = document.querySelector('header.top.finding');
    if (topHdr) {
      topHdr.classList.remove('finding');
      var fbtn = document.getElementById('find');
      if (fbtn) fbtn.setAttribute('aria-expanded', 'false');
      var srch = document.getElementById('search');
      if (srch && document.activeElement === srch) srch.blur();
      return true;
    }
    return false;
  };

  /* Dismissible state for fault warning bar (reset automatically when scan timestamp changes) */
  function faultDismissKey(st) {
    return 'af-fault-hide-' + (st.dayLabel || '') + '|' + (st.healthAt || '');
  }
  function isFaultHidden(st) {
    try { return sessionStorage.getItem(faultDismissKey(st)) === '1'; } catch (_) { return false; }
  }
  function setFaultHidden(st, hide) {
    try {
      if (hide) sessionStorage.setItem(faultDismissKey(st), '1');
      else sessionStorage.removeItem(faultDismissKey(st));
    } catch (_) {}
  }

  /* Unified status chip and banner across ALL 6 pages */
  function statusUI() {
    if (!window.AF_STATUS) return;
    var st = window.AF_STATUS.get();
    var c = document.getElementById('status') || document.querySelector('.top .chip');
    var faultBannerVisible = st.state === 'fault' && st.showBanner && !isFaultHidden(st);
    if (c && st.chipText && st.state !== 'loading') {
      put(c, st.chipText);
      c.classList.remove('ok', 'warn', 'bad', 'af-old');
      if (st.chipClass) c.classList.add(st.chipClass);
      c.setAttribute('data-af-state', st.state);
      if (st.chipTitle && c.title !== st.chipTitle) c.title = st.chipTitle;
      if (st.state === 'fault') {
        if (c.getAttribute('role') !== 'button') c.setAttribute('role', 'button');
        if (c.getAttribute('tabindex') !== '0') c.setAttribute('tabindex', '0');
        if (c.getAttribute('aria-controls') !== 'afOffline') c.setAttribute('aria-controls', 'afOffline');
        var exp = faultBannerVisible ? 'true' : 'false';
        if (c.getAttribute('aria-expanded') !== exp) c.setAttribute('aria-expanded', exp);
        if (!c.dataset.afFaultWired) {
          c.dataset.afFaultWired = '1';
          var toggleFault = function () {
            var cur = window.AF_STATUS ? window.AF_STATUS.get() : null;
            if (!cur || cur.state !== 'fault') return;
            setFaultHidden(cur, !isFaultHidden(cur));
            statusUI();
          };
          c.addEventListener('click', toggleFault);
          c.addEventListener('keydown', function (ev) {
            if (ev.key === 'Enter' || ev.key === ' ') {
              ev.preventDefault();
              toggleFault();
            }
          });
        }
      } else {
        if (c.hasAttribute('role')) c.removeAttribute('role');
        if (c.hasAttribute('tabindex')) c.removeAttribute('tabindex');
        if (c.hasAttribute('aria-controls')) c.removeAttribute('aria-controls');
        if (c.hasAttribute('aria-expanded')) c.removeAttribute('aria-expanded');
      }
    }

    var bar = document.getElementById('afOffline');
    var shouldShowBar = st.state === 'fault' ? faultBannerVisible : st.showBanner;
    if (!shouldShowBar) {
      if (bar) bar.remove();
    } else {
      if (!bar) {
        bar = document.createElement('div');
        bar.id = 'afOffline';
        bar.setAttribute('role', 'status');
        var top = document.querySelector('header.top');
        if (top && top.parentNode) top.parentNode.insertBefore(bar, top.nextSibling);
      }
      bar.className = 'af-status-bar ' + (st.bannerKind || '');
      bar.setAttribute('data-af-state', st.state);
      if (st.state === 'offline' && net.back) {
        if (!bar.querySelector('button')) {
          bar.innerHTML = 'You’re back online. <button type="button">Load the newest scan</button>';
          bar.querySelector('button').onclick = function () { location.reload(); };
        }
      } else if (st.state === 'server-error') {
        if (!bar.querySelector('button') || bar.getAttribute('data-msg') !== st.bannerText) {
          bar.setAttribute('data-msg', st.bannerText);
          bar.innerHTML = '';
          bar.appendChild(document.createTextNode(st.bannerText + ' '));
          var rb = document.createElement('button');
          rb.type = 'button';
          rb.textContent = 'Try again';
          rb.onclick = function () { location.reload(); };
          bar.appendChild(rb);
        }
      } else if (st.state === 'fault') {
        var hasRunbox = !!document.querySelector('details.runbox');
        var faultSig = st.bannerText + '|' + (hasRunbox ? '1' : '0');
        if (bar.getAttribute('data-msg') !== faultSig) {
          bar.setAttribute('data-msg', faultSig);
          bar.innerHTML = '';
          var span = document.createElement('span');
          span.className = 'af-status-msg';
          span.textContent = st.bannerText;
          bar.appendChild(span);
          var acts = document.createElement('span');
          acts.className = 'af-status-acts';
          if (hasRunbox) {
            var detBtn = document.createElement('button');
            detBtn.type = 'button';
            detBtn.className = 'af-status-link';
            detBtn.textContent = 'See run details';
            detBtn.onclick = function () {
              var rbEl = document.querySelector('details.runbox');
              if (rbEl) {
                rbEl.open = true;
                rbEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }
            };
            acts.appendChild(detBtn);
          }
          var disBtn = document.createElement('button');
          disBtn.type = 'button';
          disBtn.textContent = 'Dismiss';
          disBtn.setAttribute('aria-label', 'Dismiss scan warning');
          disBtn.onclick = function () {
            setFaultHidden(st, true);
            statusUI();
          };
          acts.appendChild(disBtn);
          bar.appendChild(acts);
        }
      } else {
        put(bar, st.bannerText);
      }
    }

    if (isFree || isGetApp) return;
    var mainEl = document.getElementById('main');
    var hasEmptyShell = !!(mainEl && /Nothing scored yet/i.test(mainEl.textContent) && (net.serverError || net.offline));
    if (!net.missing && !hasEmptyShell) {
      document.documentElement.removeAttribute('data-afnodata');
      var oldNo = document.getElementById('afNoData');
      if (oldNo) oldNo.remove();
      return;
    }
    document.documentElement.setAttribute('data-afnodata', '');
    var main = mainEl;
    if (main) {
      var el = document.getElementById('afNoData');
      if (!el) {
        el = document.createElement('div');
        el.id = 'afNoData';
        el.className = 'af-note';
        main.insertBefore(el, main.firstChild);
      }
      var sig = st.state + '|' + st.missingTitle;
      if (el.getAttribute('data-sig') !== sig) {
        el.setAttribute('data-sig', sig);
        el.innerHTML = '<h2></h2><p></p><button type="button">Try again</button>';
        el.querySelector('h2').textContent = st.missingTitle || 'The scan didn’t load';
        el.querySelector('p').textContent = st.missingBody || 'Try again shortly.';
        el.querySelector('button').onclick = function () { location.reload(); };
      }
    }
  }

  function ask() {
    if (page() !== 'ask') return;
    swapText(document.querySelector('#sub .help b'), /Each line says which file and date it came from\./, 'Each line says where it came from and when.');
    var list = document.querySelector('#askout ul.alist');
    if (!list) return;
    all('#askout ul.alist li', function (li) { swapWords(li, /^(\s*)Released this year:/, '$1Released in the last 12 months:'); });
    var seenFull = Object.create(null);
    var seenBiggest = Object.create(null);
    [].slice.call(list.children).forEach(function (li) {
      if (!li || li.tagName !== 'LI') return;
      var clone = li.cloneNode(true);
      [].forEach.call(clone.querySelectorAll('.asrc'), function (s) { s.remove(); });
      var txt = clone.textContent.replace(/\s+/g, ' ').trim();
      var key = txt.toLowerCase();
      if (!key) return;
      if (seenFull[key]) { li.remove(); return; }
      seenFull[key] = true;
      var m = /^biggest apps in ((?:play category:\s*)?[^:]+):\s*(.+)$/i.exec(txt);
      if (m) {
        var bodyKey = m[2].replace(/\s+/g, ' ').trim().toLowerCase();
        if (seenBiggest[bodyKey]) { li.remove(); return; }
        seenBiggest[bodyKey] = true;
      }
    });
  }

  /* Single-source app-version.json hydration for get-app.html
     - Shows plain 'coming back soon' notice with no download link when APK is unavailable
     - Leaves out missing size or missing version neatly (never shows empty MB or empty Version) */
  function hydrateGetApp() {
    if (!isGetApp) return;
    function showComingSoon() {
      var notice = document.getElementById('apkNotice');
      var a = document.getElementById('apk');
      var meta = document.getElementById('apkMeta');
      var note = document.getElementById('apkInstallNote');
      if (notice) notice.hidden = false;
      if (a) { a.hidden = true; a.removeAttribute('href'); }
      if (meta) meta.hidden = true;
      if (note) note.hidden = false;
      all('[data-ver]', function (e) { e.textContent = ''; });
      all('[data-ver-wrap]', function (e) { e.hidden = true; });
      var vd = document.querySelector('[data-verday]');
      if (vd) { vd.textContent = ''; vd.hidden = true; }
    }
    fetch('app-version.json').then(function (r) { return r.ok ? r.json() : null; }).then(function (v) {
      var app = v && v.apps ? v.apps['appfinder-apk'] : v;
      if (!app || app.available === false || !app.apk_url) {
        showComingSoon();
        return;
      }
      var ver = (app.version && String(app.version).trim()) ? String(app.version).trim() : '';
      var size = (app.size_mb != null && Number(app.size_mb) > 0) ? Number(app.size_mb) : null;
      var notice = document.getElementById('apkNotice');
      var meta = document.getElementById('apkMeta');
      var note = document.getElementById('apkInstallNote');
      if (notice) notice.hidden = true;
      if (meta) meta.hidden = false;
      if (note) note.hidden = true;
      all('[data-ver]', function (e) { e.textContent = ver; });
      all('[data-ver-wrap]', function (e) { e.hidden = !ver; });
      var m = /(\d{4})-(\d\d)-(\d\d)/.exec(app.date || '');
      var vd = document.querySelector('[data-verday]');
      if (vd) {
        if (m) { vd.textContent = Number(m[3]) + ' ' + MONTHS[Number(m[2]) - 1] + ' ' + m[1]; vd.hidden = false; }
        else { vd.textContent = ''; vd.hidden = true; }
      }
      var a = document.getElementById('apk');
      if (a) {
        a.hidden = false;
        a.href = app.apk_url + (ver ? '?v=' + encodeURIComponent(ver) : '');
        a.textContent = size ? 'Download for Android (' + size + ' MB)' : 'Download for Android';
      }
    }).catch(function () { showComingSoon(); });
  }

  /* Shared Design options panel for standalone pages (free-apps.html and get-app.html) */
  function wireStandaloneDesign() {
    if (!isFree && !isGetApp) return;
    var btn = document.getElementById('design'), pn = document.getElementById('designpanel');
    if (!btn || !pn || btn.dataset.afDesign) return;
    btn.dataset.afDesign = '1';
    var WARM = {
      bar: [['', 'Match', ''], ['petrol', 'Petrol', '#164950'], ['clay', 'Clay red', '#8A3322'], ['moss', 'Moss', '#4A5420']],
      cards: [['', 'Cream', '#F5EAD2'], ['honey', 'Honey', '#F0CB77'], ['mint', 'Sage', '#C6D7A9'], ['sky', 'Sea mist', '#B4D0CF']]
    };
    var MATCH = { '': '#0B2A9C', gold: '#2F5A3A', teal: '#164950', leaf: '#2C5230', tomato: '#7A2A1E' };
    var OPTS = [
      ['look', 'Page colour', [['', 'Blue', '#1746E0'], ['gold', 'Gold', '#E3A83A'], ['teal', 'Sea', '#6FB3B5'], ['leaf', 'Leaf', '#A3BF5B'], ['tomato', 'Clay', '#CE7A48']]],
      ['bar', 'Top bar colour', [['', 'Match', '#0B2A9C'], ['petrol', 'Petrol', '#0E4A5E'], ['midnight', 'Midnight', '#08164A'], ['azure', 'Azure', '#0A5CC2']]],
      ['cards', 'Card colour', [['', 'Ice', '#E3ECFF'], ['sky', 'Sea mist', '#C4DDE3'], ['aqua', 'Aqua', '#B5E6F6'], ['steel', 'Steel', '#C6D2EA']]],
      ['back', 'Background', [['', 'Plain'], ['sun', 'Sunrise'], ['stripe', 'Stripes'], ['dots', 'Dots']]],
      ['font', 'Lettering', [['', 'Chunky'], ['round', 'Round'], ['neat', 'Neat']]],
      ['size', 'Text size', [['', 'Normal'], ['large', 'Large']]],
      ['motion', 'Motion', [['', 'On'], ['off', 'Still']]]
    ];
    var R = document.documentElement;
    function optsNow() {
      var k = R.getAttribute('data-look') || '';
      return OPTS.map(function (o) {
        var w = k && WARM[o[0]];
        if (!w) return o;
        return [o[0], o[1], w.filter(function (v) { return !(k === 'tomato' && (v[0] === 'moss' || v[0] === 'mint')); }).map(function (v) { return v[2] ? v : [v[0], v[1], MATCH[k] || MATCH.gold]; })];
      });
    }
    function prefNow(o) {
      var c = R.getAttribute('data-' + o[0]) || '';
      return o[2].some(function (v) { return v[0] === c; }) ? c : '';
    }
    function set(k, v) {
      if (v) R.setAttribute('data-' + k, v); else R.removeAttribute('data-' + k);
      try { if (v) localStorage.setItem('af-' + k, v); else localStorage.removeItem('af-' + k); } catch (_) {}
    }
    function draw() {
      pn.innerHTML = '<div class="dh"><h4>Design options</h4><button type="button" class="lk" data-do="close">Close</button></div><div class="dgrid">' + optsNow().map(function (o) {
        var c = prefNow(o);
        return '<div><p>' + o[1] + '</p><div class="drow">' + o[2].map(function (v) {
          return '<button type="button" class="dopt' + (v[0] === c ? ' on' : '') + '" data-pref="' + o[0] + '" data-val="' + v[0] + '">' + (v[2] ? '<i style="background:' + v[2] + '"></i>' : '') + v[1] + '</button>';
        }).join('') + '</div></div>';
      }).join('') + '</div><div class="dsave" style="padding-top:14px"><div class="drow"><button type="button" class="dopt" data-do="reset">Back to standard</button></div></div><small>Remembered in this browser, on every page. Saved looks are on Top picks.</small>';
    }
    btn.onclick = function () { pn.hidden = !pn.hidden; btn.setAttribute('aria-expanded', !pn.hidden); if (!pn.hidden) draw(); };
    pn.onclick = function (e) {
      var d = e.target.closest('[data-do]'), b = e.target.closest('[data-pref]');
      if (d && d.dataset.do === 'close') { pn.hidden = true; btn.setAttribute('aria-expanded', 'false'); btn.focus(); return; }
      if (d) OPTS.forEach(function (o) { set(o[0], ''); });
      if (b) set(b.dataset.pref, b.dataset.val);
      if (d || b) draw();
    };
  }

  /* These groups are scored from Apple's US store, so never show them as "Play" categories. Words on screen only:
     ids, links, search and the saved data keep the name they came with. Ask cleans its own answers. */
  function swapWords(el, from, to) {
    [].forEach.call(el.childNodes, function (t) { if (t.nodeType === 3 && from.test(t.nodeValue)) t.nodeValue = t.nodeValue.replace(from, to); });
  }
  function playNames() {
    var was = /\bPlay category:\s*/, now = 'Category: ';
    all('#main .tgrid b, #main .map title, #main .mmore li', function (el) { swapWords(el, was, now); });
    all('#main [aria-label*="Play category:"]', function (el) { el.setAttribute('aria-label', el.getAttribute('aria-label').replace(was, now)); });
  }

  /* Enlarged text: a phone or browser can make the letters bigger without telling the page. Measure a hidden
     16px letter and the menu words; well above normal turns on the roomier layout (data-af-bigtext in af-fix.css). */
  function textRoom() {
    var root = document.documentElement, n = document.getElementById('nav'), probe = document.getElementById('afTextProbe');
    if (!probe) {
      probe = document.createElement('span');
      probe.id = 'afTextProbe';
      probe.setAttribute('aria-hidden', 'true');
      probe.textContent = 'A';
      document.body.appendChild(probe);
      if (typeof ResizeObserver !== 'undefined') {
        var ro = new ResizeObserver(function () { textRoom(); });
        [probe, n, document.querySelector('.brand .bs')].forEach(function (el) { if (el) ro.observe(el); });
      }
      window.addEventListener('resize', textRoom);
    }
    var link = n && n.querySelector('a'), word = 0;
    if (link && link.firstChild) {
      var r = document.createRange();
      r.selectNodeContents(link);
      var box = r.getClientRects()[0];
      word = box ? box.height : 0;
    }
    var on = probe.getBoundingClientRect().height > 18.4 || word > 25;
    if (on !== root.hasAttribute('data-af-bigtext')) { if (on) root.setAttribute('data-af-bigtext', ''); else root.removeAttribute('data-af-bigtext'); }
    if (on && n) {
      var h = Math.ceil(n.getBoundingClientRect().height) + 'px';
      if (root.style.getPropertyValue('--af-nav-h') !== h) root.style.setProperty('--af-nav-h', h);
    }
  }

  function polish() { nav(); playNames(); textRoom(); hero(); lists(); mine(); ask(); runHealth(); statusUI(); syncDesignState(); }
  var watch = new MutationObserver(function () { polish(); watch.takeRecords(); });
  ['nav', 'hero', 'main', 'sub', 'status', 'strip'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) watch.observe(el, { childList: true, subtree: true });
  });
  var designPanelEl = document.getElementById('designpanel');
  if (designPanelEl && typeof MutationObserver !== 'undefined') {
    new MutationObserver(syncDesignState).observe(designPanelEl, { attributes: true, attributeFilter: ['hidden'] });
  }
  document.addEventListener('click', function (ev) {
    var link = ev.target.closest && ev.target.closest('#main .mcard a.mbtn');
    if (!link || !isOfflineNow()) return;
    ev.preventDefault();
    ev.stopPropagation();
    var card = link.closest('.mcard');
    if (card) {
      var note = card.querySelector('.af-mbtn-offnote');
      if (!note) {
        note = document.createElement('p');
        note.className = 'af-mbtn-offnote';
        note.setAttribute('role', 'status');
        note.setAttribute('aria-live', 'polite');
        var acts = link.parentNode;
        if (acts && acts.parentNode) acts.parentNode.insertBefore(note, acts.nextSibling);
        else card.appendChild(note);
      }
      var href = link.getAttribute('href') || '';
      note.textContent = /\.apk(?:[?#]|$)/i.test(href)
        ? 'You’re offline. Connect to the internet to download this app.'
        : 'You’re offline. Connect to the internet to open this app in your browser.';
    }
  }, true);
  window.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && (isFree || isGetApp)) {
      var pn = document.getElementById('designpanel');
      if (pn && !pn.hidden) { ev.preventDefault(); window.afHandleBack(); }
    }
  });
  window.addEventListener('af-net', polish);
  window.addEventListener('offline', function () { net.offline = true; net.back = false; polish(); });
  window.addEventListener('online', function () { if (net.offline) { net.back = true; polish(); } });
  window.addEventListener('hashchange', function () { setTimeout(polish, 0); });
  if (window.AF_STATUS && window.AF_STATUS.ensure) window.AF_STATUS.ensure();
  hydrateGetApp();
  wireStandaloneDesign();
  polish();
})();

/* The scan's own service worker saves only four files. Add the rest, plus the pictures on this page,
   so one visit is enough to open the site offline. */
(function () {
  if (!('serviceWorker' in navigator) || !window.caches) return;
  window.addEventListener('load', function () {
    navigator.serviceWorker.ready.then(function () {
      setTimeout(function () {
        caches.keys().then(function (names) {
          var afNames = names.filter(function (n) { return n.indexOf('af-') === 0; });
          var keepName = afNames.indexOf('af-wave15-v5') >= 0 ? 'af-wave15-v5' : afNames.pop();
          afNames.forEach(function (n) { if (n !== keepName) caches.delete(n).catch(function () {}); });
          return keepName ? caches.open(keepName) : null;
        }).then(function (c) {
          if (!c) return;
          var want = ['./', 'index.html', 'my-apps.html', 'ask.html', 'all-apps.html', 'free-apps.html', 'get-app.html', 'af-swaps.json', 'app-version.json', 'data/my_apps.json', 'data/ask_index.json', 'data/dash_feed.json'];
          [].forEach.call(document.querySelectorAll('script[src],link[rel="stylesheet"],img'), function (e) { want.push(e.src || e.href); });
          want.map(function (u) { return new URL(u, location.href).href; }).filter(function (u, i, a) { return u.indexOf(location.origin) === 0 && a.indexOf(u) === i; }).forEach(function (u) {
            c.match(u).then(function (hit) { if (!hit) return c.add(u); }).catch(function () {});
          });
        }).catch(function () {});
      }, 1200);
    });
  });
})();
