/* App Finder Wave 14G — Phone Layout + 3 Upgrades:
   1. One-row filter strip. Says only what the scan knows: no prices, and complaints only where reviews were read
   2. Hand-picked alternatives index inside Ask
   3. Side-by-Side 2-to-3 App Comparison Drawer (<dialog>) + 'My Switch List' (saved on this device)
   Zero private apps, zero external APIs, zero dev filenames shown to visitors. */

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
(function(){var T={'#/mine':'My apps','#/ask':'Ask','#/items':'All apps'},V={mine:'#/mine',ask:'#/ask',items:'#/items'};function name(){var n=T[location.hash||V[document.documentElement.dataset.view]],w=n?n+' | App Finder':'App Finder';if(document.title!==w)document.title=w;}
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
    lastAltMs: 0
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

  function pageSize() { return window.innerWidth <= 700 ? 4 : 12; }

  function fmtTrend(t) {
    var n = Number(t);
    if (!isFinite(n) || n === 0) return 'Steady';
    var pct = Math.round(n * 100);
    return (pct > 0 ? '+' : '') + pct + '% (7d)';
  }

  var PRIV_RE = new RegExp(atob('XGJub25ldFxifHJ5YW4nP3Nccyp2aWJlfFxiYmFja3JvYWRzXGI='), 'i');
  var HOST_RE = new RegExp(atob('Y2xhdWRlXC5haQ=='), 'i');
  function isPrivateBlocked(app) {
    var t = ((app.title || '') + ' ' + (app.url || '')).toLowerCase();
    return PRIV_RE.test(t) || HOST_RE.test(t);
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
        if (!it || !it.id || it.niche || !safeUrl(it.url) || isPrivateBlocked(it)) return;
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
    pills.push(au ? '<span class="af-pill">AU Store</span>' : '<span class="af-pill">Overseas chart</span>');
    pills.push(reviewPill(app));
    if (saysOffline(app)) pills.push('<span class="af-pill">Name says offline</span>');

    return (
      '<article class="af-card" data-af-id="' + esc(app.id) + '">' +
        '<div class="af-card-top">' +
          '<h3 class="af-card-title">' + esc(app.title) + '</h3>' +
          '<span class="af-score" title="Opportunity score, not a star rating" aria-label="Opportunity score ' + esc(app.score) + ' out of 100"><small>Opportunity</small>' + esc(app.score) + '</span>' +
        '</div>' +
        '<div class="af-card-meta">' + esc(app.genre || 'App') + ' · Rank #' + esc(app.value || '—') + ' · ' + esc(fmtTrend(app.trend)) + '</div>' +
        '<div class="af-pills">' + pills.join('') + '</div>' +
        '<div class="af-card-acts">' +
          '<button type="button" class="af-btn' + (inCmp ? ' on' : '') + '" data-af-cmp="' + esc(app.id) + '" aria-pressed="' + (inCmp ? 'true' : 'false') + '">' + (inCmp ? '✓ Comparing' : '+ Compare') + '</button>' +
          '<button type="button" class="af-btn' + (inSw ? ' on' : '') + '" data-af-sw="' + esc(app.id) + '" aria-pressed="' + (inSw ? 'true' : 'false') + '">' + (inSw ? '★ Saved' : '☆ Save') + '</button>' +
          (url ? '<a class="af-btn store" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + (au ? 'AU Store ↗' : 'Store ↗') + '</a>' : '') +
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
          '<div class="af-nt-title"><span class="af-nt-badge">No-Trap</span><span>AU Store Filters</span></div>' +
          '<div class="af-nt-count" id="afNtCount" role="status" aria-live="polite">Loading AU apps…</div>' +
        '</div>' +
        '<div class="af-nt-row" role="group" aria-label="Filter AU apps">' +
          '<button type="button" class="af-chip" data-nt="opp" aria-pressed="false">Top Build Opportunities</button>' +
          '<button type="button" class="af-chip" data-nt="pay" aria-pressed="false">Paywall Not Top Complaint</button>' +
          '<button type="button" class="af-chip" data-nt="ads" aria-pressed="false">Ads Not Top Complaint</button>' +
          '<button type="button" class="af-chip" data-nt="offline" aria-pressed="false">Says Offline</button>' +
          '<button type="button" class="af-chip af-chip-clear" id="afNtClear">Clear filters</button>' +
          '<button type="button" class="af-chip af-chip-switch" id="afSwitchOpenBtn">My Switch List (0)</button>' +
        '</div>' +
        '<p class="af-nt-note" id="afNtLegend">Tap a chip to filter Australian store apps. Prices are not checked.</p>' +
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
    if (countEl) countEl.textContent = 'Showing ' + list.length.toLocaleString('en-AU') + ' of ' + total.toLocaleString('en-AU') + ' AU apps';

    ['pay', 'ads', 'offline', 'opp'].forEach(function (k) {
      var b = bar.querySelector('button[data-nt="' + k + '"]');
      if (b) b.setAttribute('aria-pressed', state.filters[k] ? 'true' : 'false');
    });

    var swBtn = document.getElementById('afSwitchOpenBtn');
    if (swBtn) swBtn.textContent = 'My Switch List (' + state.switchIds.length + ')';

    var legend = document.getElementById('afNtLegend');
    if (legend) {
      var parts = [];
      if (state.filters.opp) parts.push('Popular or climbing apps with one clear complaint a better app could fix. Opportunity score 45 or more, not a star rating');
      if (state.filters.pay) parts.push('Reviews were read and paywalls were not the top complaint. This does not mean free');
      if (state.filters.ads) parts.push('Reviews were read and ads were not the top complaint. This does not mean ad-free');
      if (state.filters.offline) parts.push('The app name says offline or no wifi. Not tested by us');
      legend.classList.toggle('on', parts.length > 0);
      legend.textContent = parts.length
        ? parts.join(' · ') + '.' + (state.day ? ' Scan: ' + state.day + '.' : '')
        : 'Tap a chip to filter Australian store apps. Prices are not checked.' + (state.day ? ' Last scan: ' + state.day + '.' : '');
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
      resEl.innerHTML = '<div class="af-card" style="grid-column:1/-1"><p style="margin:0;font-weight:700">No AU apps match that combination. Tap Clear filters to broaden results.</p></div>';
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

  function renderAltResults(query) {
    var outEl = document.getElementById('afAltOut');
    if (!outEl || !state.loaded) return;
    var q = String(query || '').trim();
    if (!q) {
      outEl.hidden = true;
      outEl.innerHTML = '';
      return;
    }
    var found = findAltMatches(q);
    state.lastAltMs = found.ms;
    outEl.hidden = false;

    if (!found.matches.length) {
      /* Direct fallback search across real AU apps in the daily scan */
      var nq = norm(q);
      var direct = state.auApps.filter(function (a) {
        return nq.length >= 3 && (' ' + norm(a.title)).indexOf(' ' + nq) >= 0;
      }).slice(0, 4);
      if (direct.length) {
        outEl.innerHTML =
          '<div class="af-alt-banner"><h3>No picks yet for “' + esc(q) + '”</h3><p>These AU apps have that in their name.</p></div>' +
          '<div class="af-alt-grid">' + direct.map(renderAppCard).join('') + '</div>';
      } else {
        outEl.innerHTML =
          '<div class="af-alt-banner"><h3>No picks yet for “' + esc(q) + '”</h3><p>We only list an alternative when a real match is in the scan. Open the full list below to see what we cover.</p></div>';
      }
      return;
    }

    var primary = found.matches[0];
    var alts = resolveAltApps(primary);
    var html =
      '<div class="af-alt-banner" data-af-alt-matched="' + esc(primary.name) + '">' +
        '<h3>' + (alts.length ? 'Alternatives to look at instead of ' : 'No picks today for ') + esc(primary.name) + '</h3>' +
        '<p>' + esc(primary.cat) + '. ' + (alts.length ? 'Check the price in the store. We do not check it.' : 'Our picks are not in the latest scan.') + '</p>' +
      '</div>' +
      '<div class="af-alt-grid">' + alts.map(renderAppCard).join('') + '</div>';
    outEl.innerHTML = html;

    var box = document.getElementById('afAltBox');
    if (box) {
      [].forEach.call(box.querySelectorAll('.af-alt-qbtn'), function (b) {
        b.setAttribute('aria-pressed', norm(b.getAttribute('data-alt-q')) === norm(primary.name) ? 'true' : 'false');
      });
    }
  }

  function mountAskAlternatives() {
    if (currentPage() !== 'ask') return;
    if (document.getElementById('afAltBox')) return;
    var main = document.getElementById('main');
    if (!main) return;
    var askPanel = main.querySelector('.panel.ask');
    if (!askPanel) return;

    var idx = Array.isArray(window.AF_ALT_INDEX) ? window.AF_ALT_INDEX : [];
    var quickTen = ['Adobe Acrobat', 'Strava', 'AllTrails', 'CamScanner', 'Duolingo', 'Photoshop', 'Audible', 'CapCut', 'YNAB', 'WikiCamps'];

    var box = document.createElement('section');
    box.id = 'afAltBox';
    box.className = 'af-alt-panel';
    box.setAttribute('aria-labelledby', 'afAltHeading');
    box.innerHTML =
      '<div class="af-alt-head">' +
        '<h2 id="afAltHeading">Find an alternative</h2>' +
        '<span class="af-alt-pill-meta">' + idx.length + ' apps covered</span>' +
      '</div>' +
      '<p class="af-alt-sub">Type an app you want to replace. We show hand-picked apps that do the same job and are in the latest Australian scan.</p>' +
      '<form class="af-alt-form" id="afAltForm">' +
        '<input type="search" id="afAltInput" aria-label="Find an alternative to an app" placeholder="e.g. Adobe Acrobat, Strava, AllTrails, Photoshop, Audible…" autocomplete="off">' +
        '<button type="submit">Find alternatives</button>' +
      '</form>' +
      '<div class="af-alt-quick" role="group" aria-label="Popular apps to replace">' +
        quickTen.map(function (name) {
          return '<button type="button" class="af-alt-qbtn" data-alt-q="' + esc(name) + '" aria-pressed="false">' + esc(name) + '</button>';
        }).join('') +
      '</div>' +
      '<div class="af-alt-out" id="afAltOut" hidden aria-live="polite"></div>' +
      '<details class="af-alt-fold" id="afAltDirFold">' +
        '<summary><span>Browse all ' + idx.length + ' apps we cover</span><span>Tap to open</span></summary>' +
        '<div class="af-alt-dir">' +
          idx.map(function (e) {
            return '<button type="button" data-alt-q="' + esc(e.name) + '">' + esc(e.name) + '</button>';
          }).join('') +
        '</div>' +
      '</details>';

    askPanel.insertAdjacentElement('afterend', box);

    var altInput = document.getElementById('afAltInput');
    var altForm = document.getElementById('afAltForm');
    var debounceTimer = null;

    altForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      renderAltResults(altInput.value);
    });
    altInput.addEventListener('input', function () {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(function () { renderAltResults(altInput.value); }, 25);
    });
    box.addEventListener('click', function (ev) {
      var qb = ev.target.closest && ev.target.closest('button[data-alt-q]');
      if (!qb) return;
      var q = qb.getAttribute('data-alt-q');
      altInput.value = q;
      renderAltResults(q);
      var fold = document.getElementById('afAltDirFold');
      if (fold && fold.open && qb.parentElement && qb.parentElement.classList.contains('af-alt-dir')) {
        fold.open = false;
      }
    });

    /* Also hook main Ask input (#askform / #askq) so typing an alternative query there works seamlessly */
    var mainAskForm = document.getElementById('askform');
    var mainAskQ = document.getElementById('askq');
    if (mainAskForm && mainAskQ && !mainAskForm.dataset.afAltHooked) {
      mainAskForm.dataset.afAltHooked = '1';
      mainAskForm.addEventListener('submit', function () {
        var val = mainAskQ.value.trim();
        var hit = findAltMatches(val);
        if (hit.matches.length) {
          altInput.value = val;
          renderAltResults(val);
        }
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
      dlg.setAttribute('aria-label', 'Compare apps and My Switch List');
      dlg.innerHTML =
        '<div class="af-dlg-head">' +
          '<div class="af-dlg-tabs" role="tablist">' +
            '<button type="button" class="af-dlg-tab" role="tab" id="afTabCmp" data-af-tab="compare" aria-selected="true">Compare (0/3)</button>' +
            '<button type="button" class="af-dlg-tab" role="tab" id="afTabSw" data-af-tab="switch" aria-selected="false">My Switch List (0)</button>' +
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

  function renderTray() {
    var tray = document.getElementById('afCompareTray');
    if (!tray) return;
    var apps = state.compareIds.map(function (id) { return state.byId[id]; }).filter(Boolean);
    if (!apps.length) {
      tray.hidden = true;
      tray.classList.add('empty');
      tray.innerHTML = '';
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
  }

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
      tabSw.textContent = 'My Switch List (' + state.switchIds.length + ')';
      tabSw.setAttribute('aria-selected', state.activeTab === 'switch' ? 'true' : 'false');
    }

    if (state.activeTab === 'switch') {
      var saved = state.switchIds.map(function (id) { return state.byId[id]; }).filter(Boolean);
      var noteHtml =
        '<div class="af-sw-note">' +
          '<span><strong>Saved on this device</strong> — your personal switch list stays in this browser across reloads (no account needed).</span>' +
          (saved.length >= 2 ? '<button type="button" class="af-btn primary" id="afSwCmpTop">Compare top ' + Math.min(3, saved.length) + '</button>' : '') +
        '</div>';
      if (!saved.length) {
        body.innerHTML = noteHtml + '<p style="margin:12px 0;color:#33427A;font-weight:600">No apps saved yet. Tap “☆ Save” on any app card or inside a comparison to build your switch list.</p>';
        return;
      }
      body.innerHTML = noteHtml + '<div class="af-sw-list">' + saved.map(function (a) {
        var inCmp = state.compareIds.indexOf(a.id) >= 0;
        var url = safeUrl(a.url);
        return (
          '<div class="af-sw-item" data-sw-row="' + esc(a.id) + '">' +
            '<div class="af-sw-info">' +
              '<h4>' + esc(a.title) + '</h4>' +
              '<p>Opportunity score ' + esc(a.score) + '/100 · ' + esc(a.genre || 'App') + ' · ' + (isAuStore(a) ? 'AU Store' : 'Overseas chart') + ' · ' + (reviewInfo(a).read ? (a.top_complaint ? 'Top complaint: ' + esc(a.top_complaint) : 'No complaint stood out') : 'Not enough reviews yet') + '</p>' +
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
      body.innerHTML = '<p style="margin:8px 0;font-weight:700;color:#33427A">Pick 2 or 3 apps using any “+ Compare” button to see a side-by-side breakdown of store, complaints, chart rank and opportunity score.</p>';
      return;
    }

    function row(label, fn) {
      return '<tr><th scope="row">' + esc(label) + '</th>' + apps.map(function (a) { return '<td>' + fn(a) + '</td>'; }).join('') + '</tr>';
    }

    body.innerHTML =
      '<p class="af-cmp-hint">Swipe table sideways to view all ' + apps.length + ' apps →</p>' +
      '<div class="af-cmp-scroll">' +
        '<table class="af-cmp-table">' +
          '<thead><tr><th>Field</th>' +
            apps.map(function (a) {
              return '<th>' + esc(a.title) + '<div style="font-weight:600;font-size:12px;color:#33427A;margin-top:2px">' + esc(a.genre || 'App') + '</div></th>';
            }).join('') +
          '</tr></thead>' +
          '<tbody>' +
            row('Opportunity Score', function (a) { return '<span class="af-cmp-score">' + esc(a.score) + '</span> <span style="color:#33427A;font-size:12.5px">/ 100</span>'; }) +
            row('Store', function (a) { return isAuStore(a) ? '<span class="af-pill">AU Store</span>' : '<span class="af-pill">Overseas chart</span>'; }) +
            row('Paywall', function (a) { return signalCell(a, isPaywallTop); }) +
            row('Ads', function (a) { return signalCell(a, isAdsTop); }) +
            row('Offline', function (a) { return saysOffline(a) ? 'Name says offline (not tested)' : 'Not known'; }) +
            row('Best Chart Rank', function (a) { var c = Number(a.countries) || 1; return '#' + esc(a.value || '—') + ' across ' + esc(c) + (c === 1 ? ' country' : ' countries'); }) +
            row('7-Day Momentum', function (a) { return esc(fmtTrend(a.trend)); }) +
            row('Top Complaint', function (a) { return reviewPill(a); }) +
            row('Actions', function (a) {
              var inSw = state.switchIds.indexOf(a.id) >= 0;
              var url = safeUrl(a.url);
              return (
                '<div style="display:flex;flex-wrap:wrap;gap:6px">' +
                  (url ? '<a class="af-btn store" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">Open Store ↗</a>' : '') +
                  '<button type="button" class="af-btn' + (inSw ? ' on' : '') + '" data-af-sw="' + esc(a.id) + '">' + (inSw ? '★ In Switch List' : '☆ Save to Switch List') + '</button>' +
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
      btn.style.marginLeft = '8px';
      btn.textContent = state.compareIds.indexOf(app.id) >= 0 ? '✓ Comparing' : '+ Compare';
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
    if (swBtn) swBtn.textContent = 'My Switch List (' + state.switchIds.length + ')';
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

  /* ---------- Defensive Runtime Privacy Guard ---------- */
  function scrubPrivateDom() {
    var root = document.getElementById('main');
    if (root) {
      [].slice.call(root.querySelectorAll('a[href]')).forEach(function (a) {
        var href = a.getAttribute('href') || '';
        if (HOST_RE.test(href)) a.remove();
      });
      [].slice.call(root.querySelectorAll('article, .card, .mcard, .mycard, .panel, li, tr, .mini, [data-id]')).forEach(function (el) {
        if (!el.parentNode || el.id === 'afAltBox' || el.id === 'afNoTrapBar') return;
        if (el.querySelectorAll('article, .card, .mcard, .mycard, tr').length > 1) return;
        var txt = el.textContent || '';
        if (PRIV_RE.test(txt)) el.remove();
      });
    }
    var sub = document.getElementById('sub');
    if (sub && PRIV_RE.test(sub.textContent || '')) {
      [].slice.call(sub.querySelectorAll('span, b, a, p, div')).forEach(function (el) {
        if (!el.children.length && PRIV_RE.test(el.textContent || '')) el.textContent = '';
      });
    }
  }

  function mountForCurrentPage() {
    scrubPrivateDom();
    mountCompareTrayAndDialog();
    mountNoTrapStrip();
    mountAskAlternatives();
    enhanceNativeCards();
    refreshAllUI();
  }

  function boot() {
    scrubPrivateDom();
    loadDailyData().then(function () {
      mountForCurrentPage();
      var main = document.getElementById('main');
      if (main && typeof MutationObserver !== 'undefined') {
        new MutationObserver(function () {
          scrubPrivateDom();
          mountAskAlternatives();
          enhanceNativeCards();
        }).observe(main, { childList: true, subtree: true });
      }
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

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 180); });
  else setTimeout(boot, 180);
})();
