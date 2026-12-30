#!/usr/bin/env node
/* Measure real published app files and linked pages into app-version.json (single source of truth).
   - If a local APK is absent (temporarily removed), marks available:false, apk_url:null, version:null, bytes:null, size_mb:null.
   - If a remote APK cannot be read, records bytes:null, size_mb:null so no size is shown. */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'app-version.json');
const MY_APPS = path.join(ROOT, 'data', 'my_apps.json');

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

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function measureOne(spec) {
  const rec = {
    name: spec.default_name,
    page_name: spec.page_name,
    available: true,
    version: spec.version || null,
    date: spec.date || null,
    apk_url: spec.apk_url,
    page_url: spec.page_url || null,
    bytes: null,
    size_mb: null
  };

  if (spec.local_file) {
    const fp = path.join(ROOT, spec.local_file);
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

  try {
    await sleep(600);
    const h = await fetch(spec.apk_url, { method: 'HEAD', redirect: 'follow' });
    if (h.ok) {
      const cl = Number(h.headers.get('content-length') || 0);
      if (cl > 0) {
        rec.bytes = cl;
        rec.size_mb = bytesToMb(cl);
      }
      const lm = isoDate(h.headers.get('last-modified'));
      if (!rec.date && lm) rec.date = lm;
    }
  } catch (_) {
    rec.bytes = null;
    rec.size_mb = null;
  }

  if (spec.page_url && /^https:\/\//i.test(spec.page_url)) {
    try {
      await sleep(600);
      const r = await fetch(spec.page_url, { redirect: 'follow' });
      if (r.ok) {
        const html = await r.text();
        const ldName = /"name"\s*:\s*"([^"]+)"/.exec(html);
        const ldVer = /"softwareVersion"\s*:\s*"([^"]+)"/.exec(html);
        const title = /<title[^>]*>([^<]+)<\/title>/i.exec(html);
        const titleName = title && title[1] ? title[1].split(/[:|·—–]/)[0].trim() : '';
        const slugNorm = spec.id.replace(/[^a-z0-9]/gi, '').toLowerCase();
        if (titleName && titleName.replace(/[^a-z0-9]/gi, '').toLowerCase().includes(slugNorm)) {
          rec.page_name = titleName;
          rec.name = titleName;
        } else if (ldName && ldName[1] && !/frequently asked/i.test(ldName[1])) {
          rec.page_name = ldName[1].trim();
          rec.name = rec.page_name;
        } else if (titleName) {
          rec.page_name = titleName;
          rec.name = titleName;
        }
        if (ldVer && ldVer[1]) rec.version = ldVer[1].trim();
      }
    } catch (_) {}
  }
  return rec;
}

function syncMyApps(manifest) {
  if (!fs.existsSync(MY_APPS)) return;
  const data = JSON.parse(fs.readFileSync(MY_APPS, 'utf8'));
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
  fs.writeFileSync(MY_APPS, JSON.stringify(data), 'utf8');
}

(async () => {
  const apps = {};
  for (const spec of APPS) {
    apps[spec.id] = await measureOne(spec);
  }
  const manifest = {
    measured_at: new Date().toISOString().slice(0, 10),
    size_unit: 'MB (decimal, 1 MB = 1,000,000 bytes)',
    apps
  };
  fs.writeFileSync(OUT, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  if (process.argv.includes('--sync-my-apps')) syncMyApps(manifest);
  console.log('Measured app-version.json:');
  for (const [id, v] of Object.entries(apps)) {
    console.log(`  ${id}: name="${v.name}" avail=${v.available} ver=${v.version} bytes=${v.bytes} size_mb=${v.size_mb} date=${v.date}`);
  }
})();
