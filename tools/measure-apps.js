#!/usr/bin/env node
/* Measure real published app files and linked pages into app-version.json (single source of truth).
   - Local APK (appfinder-apk): always reflects real disk state (never cached fallback).
   - Remote sites: polite rate + 12s timeout; if an outside site changes its <title> or is briefly down/unreachable,
     keeps the last known good measurement WITH ITS TRUE DATE (measured_at) and canonical App Finder name so an
     outside title change or outage never halts App Finder's daily publish. */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'app-version.json');
const MY_APPS = path.join(ROOT, 'data', 'my_apps.json');
const TIMEOUT_MS = 12000;
const DATE_RE = /^\d{4}-\d\d-\d\d$/;
const VER_RE = /^[0-9]+(?:\.[0-9]+){1,3}(?:[-+][A-Za-z0-9.]+)?$/;

const APPS = [
  {
    id: 'appfinder-apk',
    default_name: 'App Finder (phone app)',
    page_name: 'App Finder',
    version: '1.23',
    date: '2026-12-27',
    apk_url: 'apk/appfinder-apk.apk',
    local_file: 'apk/appfinder-apk.apk',
    page_url: 'get-app.html'
  },
  {
    id: 'survive-offline',
    default_name: 'Survive Offline',
    page_name: 'Survive Offline',
    version: '4.23',
    date: '2026-12-26',
    apk_url: 'https://github.com/Zeus4127/survive-offline/releases/download/v4.23/SurviveOffline.apk',
    page_url: 'https://zeus4127.github.io/survive-offline/'
  },
  {
    id: 'bargain-finder',
    default_name: 'Bargain Finder',
    page_name: 'Bargain Finder',
    version: null,
    date: null,
    apk_url: 'https://zeus4127.github.io/bargain-finder/BargainFinder.apk',
    page_url: 'https://zeus4127.github.io/bargain-finder/'
  },
  {
    id: 'quiet-flights',
    default_name: 'Quiet Flights',
    page_name: 'Quiet Flights',
    version: null,
    date: null,
    apk_url: 'https://zeus4127.github.io/quiet-flights/QuietFlights.apk',
    page_url: 'https://zeus4127.github.io/quiet-flights/'
  }
];

function bytesToMb(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return null;
  return Number((bytes / 1000000).toFixed(1));
}

function isoDate(d) {
  if (!d) return null;
  const dt = new Date(d);
  return isNaN(dt.getTime()) ? null : dt.toISOString().slice(0, 10);
}

function validDay(s) {
  return typeof s === 'string' && DATE_RE.test(s) ? s : null;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

function loadPrevious(outPath) {
  try {
    const raw = fs.readFileSync(outPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.apps && typeof parsed.apps === 'object') {
      return parsed;
    }
  } catch (_) {}
  return null;
}

function fetchWithTimeout(fetchFn, url, opts) {
  const o = Object.assign({}, opts);
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' && !o.signal) {
    o.signal = AbortSignal.timeout(TIMEOUT_MS);
  }
  return fetchFn(url, o);
}

function applyCachedApk(rec, prev, prevDate, reason, reasons) {
  if (prev && prev.available !== false && Number.isFinite(prev.bytes) && prev.bytes > 0) {
    rec.bytes = prev.bytes;
    rec.size_mb = bytesToMb(prev.bytes);
    if (!rec.version && prev.version) rec.version = prev.version;
    if (!rec.date && validDay(prev.date)) rec.date = prev.date;
    if (prevDate) rec.measured_at = prevDate;
    rec.stale = true;
    reasons.push(reason);
    return true;
  }
  rec.bytes = null;
  rec.size_mb = null;
  return false;
}

function markUnavailable(rec, note) {
  rec.available = false;
  rec.apk_url = null;
  rec.version = null;
  rec.date = null;
  rec.bytes = null;
  rec.size_mb = null;
  rec.note = note || 'Android download not available yet';
}

function applyCachedPage(rec, prev, prevDate, reason, reasons) {
  if (prev) {
    if (prev.page_name) rec.page_name = prev.page_name;
    if (rec.available && !rec.version && prev.version) rec.version = prev.version;
    if (rec.available && !rec.date && validDay(prev.date)) rec.date = prev.date;
    if (prevDate) rec.measured_at = prevDate;
    rec.stale = true;
    reasons.push(reason);
    return true;
  }
  return false;
}

async function measureOne(spec, opts) {
  const o = opts || {};
  const rootDir = o.rootDir || ROOT;
  const today = validDay(o.today) || new Date().toISOString().slice(0, 10);
  const fetchFn = o.fetchFn || fetch;
  const delayMs = o.delayMs != null ? o.delayMs : 600;
  const offline = !!o.offline;
  const prev = o.prev || null;
  const prevDate = validDay(prev && prev.measured_at) || validDay(o.prevMeasuredAt) || validDay(prev && prev.date) || null;

  const rec = {
    name: spec.default_name,
    page_name: spec.page_name,
    available: true,
    version: spec.version || null,
    date: spec.date || null,
    apk_url: spec.apk_url,
    page_url: spec.page_url || null,
    bytes: null,
    size_mb: null,
    measured_at: today
  };

  if (spec.local_file) {
    const fp = path.join(rootDir, spec.local_file);
    try {
      const st = fs.statSync(fp);
      if (st.isFile() && st.size > 0) {
        rec.available = true;
        rec.bytes = st.size;
        rec.size_mb = bytesToMb(st.size);
        return rec;
      }
    } catch (_) {}
    rec.available = false;
    rec.apk_url = null;
    rec.version = null;
    rec.date = null;
    rec.bytes = null;
    rec.size_mb = null;
    rec.note = 'Android download coming back soon';
    return rec;
  }

  const reasons = [];

  if (offline) {
    if (!applyCachedApk(rec, prev, prevDate, 'offline', reasons)) {
      markUnavailable(rec, (prev && prev.note) || 'Android download not available yet');
    }
    applyCachedPage(rec, prev, prevDate, 'offline', reasons);
    if (!rec.stale && prevDate) rec.measured_at = prevDate;
    if (reasons.length) rec.fallback_reason = Array.from(new Set(reasons)).join('; ');
    return rec;
  }

  // 1. Remote APK HEAD check — an app counts as installable only if its download really exists
  //    (verified bytes > 0 now, or previously verified bytes > 0 preserved across a temporary outage).
  let apkOk = false;
  try {
    if (delayMs > 0) await sleep(delayMs);
    const h = await fetchWithTimeout(fetchFn, spec.apk_url, { method: 'HEAD', redirect: 'follow' });
    const ct = (h && h.headers && h.headers.get && h.headers.get('content-type')) || '';
    if (h && h.ok && !/^text\/html\b/i.test(ct)) {
      const cl = Number((h.headers && h.headers.get && h.headers.get('content-length')) || 0);
      if (cl > 0) {
        apkOk = true;
        rec.bytes = cl;
        rec.size_mb = bytesToMb(cl);
      } else if (!applyCachedApk(rec, prev, prevDate, 'apk content-length missing', reasons)) {
        markUnavailable(rec, (prev && prev.note) || 'Android download not available yet');
      }
      const lm = isoDate(h.headers && h.headers.get && h.headers.get('last-modified'));
      if (rec.available && !rec.date && lm) rec.date = lm;
    } else if (h && (h.status === 404 || h.status === 410)) {
      markUnavailable(rec, 'Android download not available yet');
    } else {
      const code = h ? h.status : 'no-response';
      if (!applyCachedApk(rec, prev, prevDate, 'apk HTTP ' + code, reasons)) {
        markUnavailable(rec, (prev && prev.note) || 'Android download not available yet');
        if (prevDate) rec.measured_at = prevDate;
        rec.stale = true;
        reasons.push('apk HTTP ' + code);
      }
    }
  } catch (_) {
    if (!applyCachedApk(rec, prev, prevDate, 'apk unreachable', reasons)) {
      markUnavailable(rec, (prev && prev.note) || 'Android download not available yet');
      if (prevDate) rec.measured_at = prevDate;
      rec.stale = true;
      reasons.push('apk unreachable');
    }
  }

  // 2. Remote page GET check (canonical rec.name is NEVER corrupted by an outside title change)
  let pageOk = false;
  if (spec.page_url && /^https:\/\//i.test(spec.page_url)) {
    try {
      if (delayMs > 0) await sleep(delayMs);
      const r = await fetchWithTimeout(fetchFn, spec.page_url, { redirect: 'follow' });
      if (r && r.ok) {
        const html = await r.text();
        const ldVer = /"softwareVersion"\s*:\s*"([^"]+)"/.exec(html);
        const title = /<title[^>]*>([^<]+)<\/title>/i.exec(html);
        const rawTitle = title && title[1] ? title[1].trim().slice(0, 120) : '';
        const titleName = rawTitle ? rawTitle.split(/[:|·—–\-]/)[0].trim() : '';
        const slugNorm = spec.id.replace(/[^a-z0-9]/gi, '').toLowerCase();
        const titleMatchesApp = titleName && titleName.replace(/[^a-z0-9]/gi, '').toLowerCase().includes(slugNorm);

        if (rec.available) {
          if (ldVer && ldVer[1] && VER_RE.test(ldVer[1].trim())) {
            rec.version = ldVer[1].trim();
          } else if (!rec.version && prev && prev.version) {
            rec.version = prev.version;
            if (prevDate) rec.measured_at = prevDate;
            rec.stale = true;
            reasons.push('page version missing; kept prior');
          }
        }

        if (titleMatchesApp && titleName.toLowerCase() === spec.page_name.toLowerCase()) {
          rec.page_name = spec.page_name;
          pageOk = true;
        } else if (rawTitle) {
          // Outside site changed its page title: keep last known good name/page_name with its date
          rec.page_name = (prev && prev.page_name) || spec.page_name;
          rec.observed_title = rawTitle;
          if (prevDate && !apkOk) rec.measured_at = prevDate;
          rec.stale = true;
          reasons.push('outside page title changed; kept canonical name');
        } else {
          applyCachedPage(rec, prev, prevDate, 'outside page missing title', reasons);
        }
      } else {
        const code = r ? r.status : 'no-response';
        applyCachedPage(rec, prev, prevDate, 'page HTTP ' + code, reasons);
      }
    } catch (_) {
      applyCachedPage(rec, prev, prevDate, 'page unreachable', reasons);
    }
  }

  if (reasons.length) {
    rec.fallback_reason = Array.from(new Set(reasons)).join('; ');
    if (prevDate && (!apkOk || !pageOk)) {
      rec.measured_at = prevDate;
    }
  }
  return rec;
}

function syncMyApps(manifest, myAppsPath) {
  const target = myAppsPath || MY_APPS;
  if (!fs.existsSync(target)) return;
  const data = JSON.parse(fs.readFileSync(target, 'utf8'));
  if (!data || !Array.isArray(data.apps)) return;
  data.apps = data.apps.map(app => {
    const m = manifest.apps[app.id];
    const next = Object.assign({}, app);
    if (next.market && typeof next.market.from === 'string') {
      next.market = Object.assign({}, next.market, {
        from: next.market.from.replace(/\binstalls\b/gi, 'US App Store ratings')
      });
    }
    if (!m) return next;
    next.name = m.name;
    if (m.available === false || !m.apk_url) {
      next.apk_url = null;
      next.version = null;
      next.apk = null;
      if (!next.play_url && m.page_url && /^https:\/\//i.test(m.page_url)) {
        next.play_url = m.page_url;
      }
      if (app.id === 'appfinder-apk' && !/coming back soon/i.test(next.what || '')) {
        next.what = 'This website as a phone app. Android download coming back soon — use this website in your browser for now.';
      }
      return next;
    }
    next.version = m.version || null;
    next.apk_url = m.apk_url;
    if (next.apk) {
      const apk = Object.assign({}, next.apk);
      if (m.size_mb != null && Number(m.size_mb) > 0) apk.size_mb = Number(m.size_mb);
      else delete apk.size_mb;
      if (m.date) apk.date = m.date;
      else delete apk.date;
      if (m.version) apk.name = app.id === 'survive-offline' ? 'version ' + m.version : m.version;
      else delete apk.name;
      next.apk = apk;
    }
    return next;
  });
  if (data.summary) {
    data.summary.apps = data.apps.length;
    data.summary.store_apps = data.apps.filter(a => a.group === 'app').length;
  }
  fs.writeFileSync(target, JSON.stringify(data), 'utf8');
}

async function measureAll(opts) {
  const o = opts || {};
  const rootDir = o.rootDir || ROOT;
  const outPath = o.outPath || path.join(rootDir, 'app-version.json');
  const today = validDay(o.today) || new Date().toISOString().slice(0, 10);
  const prevManifest = loadPrevious(outPath);
  const prevApps = (prevManifest && prevManifest.apps) || {};
  const prevMeasuredAt = prevManifest && prevManifest.measured_at;
  const apps = {};
  for (const spec of (o.specs || APPS)) {
    apps[spec.id] = await measureOne(spec, {
      rootDir,
      today,
      fetchFn: o.fetchFn,
      delayMs: o.delayMs,
      offline: o.offline,
      prev: prevApps[spec.id] || null,
      prevMeasuredAt
    });
  }
  return {
    measured_at: today,
    size_unit: 'MB (decimal, 1 MB = 1,000,000 bytes)',
    apps
  };
}

if (require.main === module) {
  (async () => {
    const offline = process.argv.includes('--offline') || process.env.APPFINDER_OFFLINE === '1';
    const manifest = await measureAll({ offline });
    fs.writeFileSync(OUT, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    if (process.argv.includes('--sync-my-apps')) syncMyApps(manifest, MY_APPS);
    console.log('Measured app-version.json' + (offline ? ' (offline cached mode)' : '') + ':');
    for (const [id, v] of Object.entries(manifest.apps)) {
      const note = v.stale ? ` [cached from ${v.measured_at}: ${v.fallback_reason}]` : '';
      console.log(`  ${id}: name="${v.name}" avail=${v.available} ver=${v.version} bytes=${v.bytes} size_mb=${v.size_mb} date=${v.date}${note}`);
    }
  })();
} else {
  module.exports = { APPS, bytesToMb, measureOne, measureAll, syncMyApps, loadPrevious };
}
