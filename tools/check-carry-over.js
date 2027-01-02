#!/usr/bin/env node
/* Carry-over verifier for App Finder private daily engine.
   - Normalizes line endings (CRLF/LF) before hashing so fresh Windows/Unix clones behave identically.
   - Compares meaning (fields, schemas, canonical allowlists, and rules) rather than exact file
     fingerprints for files that change daily or on measurement rebuilds.
   - Contains zero private words or old names (uses positive canonical allowlists instead).
   - Optionally runs tools/check-privacy.js when --privacy-words <path> is supplied (failing safely if missing).
   Usage: node tools/check-carry-over.js [siteDir] [--privacy-words <externalFile>] */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const MANIFEST_PATH = path.join(__dirname, 'carry-over.json');
const args = process.argv.slice(2);
let targetArg = null;
let privacyWords = null;

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--privacy-words') {
    privacyWords = i + 1 < args.length ? args[++i] : '';
  } else if (!args[i].startsWith('-') && !targetArg) {
    targetArg = args[i];
  }
}

const TARGET = path.resolve(targetArg || path.join(__dirname, '..'));

if (!fs.existsSync(MANIFEST_PATH)) {
  console.error('FAIL: Missing manifest at ' + MANIFEST_PATH);
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
const failures = [];

function readNormalized(fp) {
  return fs.readFileSync(fp, 'utf8').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function sha256Text(fp) {
  return crypto.createHash('sha256').update(Buffer.from(readNormalized(fp), 'utf8')).digest('hex');
}

// 1. Check all carried-over static/template/code/data files
for (const entry of manifest.files) {
  const fp = path.join(TARGET, entry.path);
  if (!fs.existsSync(fp)) {
    failures.push(`MISSING: ${entry.path}`);
    continue;
  }
  const txt = readNormalized(fp);
  if (entry.mode === 'exact') {
    const actual = sha256Text(fp);
    if (actual !== entry.sha256) {
      failures.push(`CHANGED/REVERTED: ${entry.path} (sha256 ${actual.slice(0, 12)} != expected ${entry.sha256.slice(0, 12)})`);
    }
  }
  for (const must of (entry.must_contain || [])) {
    if (!txt.includes(must)) {
      failures.push(`MISSING_MARKER in ${entry.path}: expected "${must}"`);
    }
  }
  for (const forbid of (entry.must_not_contain || [])) {
    if (txt.includes(forbid)) {
      failures.push(`FORBIDDEN_MARKER in ${entry.path}: found "${forbid}"`);
    }
  }
}

// 2. Semantic / meaning checks for daily-changing & measured files (no exact fingerprint!)
const avPath = path.join(TARGET, 'app-version.json');
const myPath = path.join(TARGET, 'data', 'my_apps.json');
const sitePath = path.join(TARGET, 'data', 'site.json');
const boardPath = path.join(TARGET, 'data', 'board.json');
const healthPath = path.join(TARGET, 'data', 'health.json');
const askPath = path.join(TARGET, 'data', 'ask_index.json');
const swapsPath = path.join(TARGET, 'af-swaps.json');
const getAppPath = path.join(TARGET, 'get-app.html');
const apkPath = path.join(TARGET, 'apk', 'appfinder-apk.apk');

const canonicalNames = manifest.canonical_app_names || {};

let av = null;
if (fs.existsSync(avPath)) {
  try {
    av = JSON.parse(readNormalized(avPath));
    if (!av || typeof av !== 'object' || Array.isArray(av)) {
      failures.push('app-version.json is not a JSON object');
    } else {
      if (!/^\d{4}-\d\d-\d\d$/.test(String(av.measured_at || ''))) {
        failures.push('app-version.json missing valid YYYY-MM-DD measured_at');
      }
      if (!av.apps || typeof av.apps !== 'object' || Array.isArray(av.apps)) {
        failures.push('app-version.json missing apps map');
      } else {
        for (const [id, expectedName] of Object.entries(canonicalNames)) {
          const rec = av.apps[id];
          if (!rec) {
            failures.push(`app-version.json missing required app entry: ${id}`);
            continue;
          }
          if (rec.name !== expectedName) {
            failures.push(`app-version.json name mismatch for ${id}: "${rec.name}" != "${expectedName}"`);
          }
          if (rec.bytes != null) {
            const expMb = Number((rec.bytes / 1e6).toFixed(1));
            if (rec.size_mb !== expMb) {
              failures.push(`app-version.json size_mb formula mismatch for ${id}: ${rec.size_mb} != ${expMb}`);
            }
          } else if (rec.size_mb != null) {
            failures.push(`app-version.json has non-null size_mb while bytes is null for ${id}`);
          }
          if (rec.available !== false && rec.apk_url && !(Number.isFinite(rec.bytes) && rec.bytes > 0)) {
            failures.push(`app-version.json marks ${id} available with apk_url but has no verified download size (bytes=${rec.bytes})`);
          }
          if (rec.measured_at !== undefined && !/^\d{4}-\d\d-\d\d$/.test(String(rec.measured_at || ''))) {
            failures.push(`app-version.json invalid measured_at date for ${id}: ${rec.measured_at}`);
          }
          if (rec.stale === true && !/^\d{4}-\d\d-\d\d$/.test(String(rec.measured_at || ''))) {
            failures.push(`app-version.json stale/cached entry missing valid YYYY-MM-DD measured_at date for ${id}`);
          }
        }
        const af = av.apps['appfinder-apk'];
        const apkExists = fs.existsSync(apkPath);
        if (apkExists) {
          const actualBytes = fs.statSync(apkPath).size;
          if (!af || af.available === false || af.bytes !== actualBytes) {
            failures.push(`apk/appfinder-apk.apk (${actualBytes} B) out of sync with app-version.json`);
          }
        } else {
          if (af && (af.available !== false || af.apk_url)) {
            failures.push('apk/appfinder-apk.apk is absent but app-version.json still advertises an active apk_url');
          }
          if (fs.existsSync(getAppPath) && /href\s*=\s*["']apk\/appfinder-apk\.apk/i.test(readNormalized(getAppPath))) {
            failures.push('get-app.html still links directly to absent apk/appfinder-apk.apk');
          }
        }
      }
    }
  } catch (e) {
    failures.push('app-version.json JSON parse error: ' + e.message);
  }
}

if (fs.existsSync(myPath)) {
  try {
    const myRaw = readNormalized(myPath);
    const my = JSON.parse(myRaw);
    if (!my || !Array.isArray(my.apps) || !my.apps.length) {
      failures.push('data/my_apps.json missing non-empty apps array');
    } else {
      const byId = Object.create(null);
      for (const app of my.apps) byId[app.id] = app;
      for (const [id, expectedName] of Object.entries(canonicalNames)) {
        const app = byId[id];
        if (!app) { failures.push(`data/my_apps.json missing expected app ${id}`); continue; }
        if (app.name !== expectedName) {
          failures.push(`data/my_apps.json name drifted for ${id}: "${app.name}" != "${expectedName}"`);
        }
        const m = av && av.apps && av.apps[id];
        if (m) {
          if (m.available === false || !m.apk_url) {
            if (app.apk_url || app.apk) {
              failures.push(`data/my_apps.json still links unavailable APK for ${id}`);
            }
            if (m.page_url && /^https:\/\//i.test(m.page_url) && !app.play_url) {
              failures.push(`data/my_apps.json missing play_url for unavailable app ${id}`);
            }
          } else {
            if (app.apk_url && !(Number.isFinite(m.bytes) && m.bytes > 0)) {
              failures.push(`data/my_apps.json links unverified/dead APK for ${id}`);
            }
            if (app.apk && m.size_mb != null && app.apk.size_mb !== m.size_mb) {
              failures.push(`data/my_apps.json size_mb drifted for ${id}: ${app.apk.size_mb} != ${m.size_mb}`);
            }
            if (app.apk && m.size_mb == null && app.apk.size_mb != null) {
              failures.push(`data/my_apps.json kept size_mb for ${id} when unreadable in app-version.json`);
            }
            if (m.version && app.version !== m.version) {
              failures.push(`data/my_apps.json version drifted for ${id}: ${app.version} != ${m.version}`);
            }
          }
        }
      }
      const bargain = String((byId['bargain-finder'] && byId['bargain-finder'].what) || '');
      if (/fair price|carsales|what to offer|walk away/i.test(bargain) || !/not a valuation/i.test(bargain)) {
        failures.push('data/my_apps.json Bargain Finder wording went back to the false claim (it shows past sales only, not a valuation)');
      }
      if (my.summary && my.summary.apps !== my.apps.length) {
        failures.push(`data/my_apps.json summary.apps (${my.summary.apps}) != apps.length (${my.apps.length})`);
      }
    }
    if (/\binstalls\b/i.test(myRaw)) {
      failures.push('data/my_apps.json contains "installs" wording');
    }
  } catch (e) {
    failures.push('data/my_apps.json JSON parse error: ' + e.message);
  }
}

if (fs.existsSync(sitePath)) {
  try {
    const site = JSON.parse(readNormalized(sitePath));
    const xLabel = String((site && site.map && site.map.x_label) || '');
    if (!/US App Store rating counts/i.test(xLabel)) {
      failures.push('data/site.json map.x_label missing "US App Store rating counts"');
    }
    if (/\binstalls\b/i.test(xLabel)) {
      failures.push('data/site.json map.x_label reverted to "installs" wording');
    }
  } catch (e) {
    failures.push('data/site.json JSON parse error: ' + e.message);
  }
}

if (fs.existsSync(boardPath)) {
  try {
    const board = JSON.parse(readNormalized(boardPath));
    if (!/^\d{4}-\d\d-\d\d$/.test(String(board.day || ''))) {
      failures.push('data/board.json missing valid YYYY-MM-DD day');
    }
    if (!Array.isArray(board.items) || board.items.length < 10) {
      failures.push('data/board.json items array missing or suspiciously small');
    }
  } catch (e) {
    failures.push('data/board.json JSON parse error: ' + e.message);
  }
}

if (fs.existsSync(healthPath)) {
  try {
    const health = JSON.parse(readNormalized(healthPath));
    if (typeof health.verdict !== 'string' || !health.verdict.trim()) {
      failures.push('data/health.json missing verdict string');
    }
  } catch (e) {
    failures.push('data/health.json JSON parse error: ' + e.message);
  }
}

if (fs.existsSync(askPath)) {
  try {
    const ask = JSON.parse(readNormalized(askPath));
    if (!Array.isArray(ask.cards) || !Array.isArray(ask.facts)) {
      failures.push('data/ask_index.json missing cards/facts arrays');
    }
  } catch (e) {
    failures.push('data/ask_index.json JSON parse error: ' + e.message);
  }
}

if (fs.existsSync(swapsPath)) {
  try {
    const swaps = JSON.parse(readNormalized(swapsPath));
    if (!Array.isArray(swaps.items) || swaps.items.length < 90) {
      failures.push('af-swaps.json items array missing or truncated');
    }
    for (const s of (swaps.items || [])) {
      const joined = [s.pr, s.get, s.lose, s.ls || '', s.ads, s.off, s.acc].join(' ');
      if (/(?<![A-Za-z])\$\d/.test(joined)) failures.push(`af-swaps.json #${s.id} has bare $ currency`);
      if (!s.f && (s.ads !== 'Not applicable' || s.off !== 'Not applicable' || s.acc !== 'Not applicable')) {
        failures.push(`af-swaps.json #${s.id} leaks non-applicable fields into free slot`);
      }
      for (const u of (s.src || [])) {
        if (!/^https:\/\//i.test(u)) failures.push(`af-swaps.json #${s.id} has non-HTTPS URL: ${u}`);
        if (/\/api\/|api\.wordpress\.org|download\.blender\.org\/release/i.test(u)) {
          failures.push(`af-swaps.json #${s.id} has non-readable API/dir URL: ${u}`);
        }
      }
    }
  } catch (e) {
    failures.push('af-swaps.json JSON parse error: ' + e.message);
  }
}

// 3. Check icons folder has no unexpected private app-* icons
const iconsDir = path.join(TARGET, 'icons');
if (fs.existsSync(iconsDir)) {
  const allowed = new Set(manifest.allowed_app_icons || []);
  for (const name of fs.readdirSync(iconsDir)) {
    if (name.startsWith('app-') && !allowed.has(name)) {
      failures.push(`UNEXPECTED_APP_ICON: icons/${name} (private icons must not be published)`);
    }
  }
}

// 4. Optional external privacy scan when --privacy-words is passed (fails safely if missing/unreadable)
if (privacyWords !== null) {
  const privScript = path.join(__dirname, 'check-privacy.js');
  const res = spawnSync(process.execPath, [privScript, TARGET, '--words', privacyWords], { encoding: 'utf8' });
  if (res.status !== 0) {
    failures.push('PRIVACY_CHECK_FAILED: ' + ((res.stdout || '') + (res.stderr || '')).trim());
  }
}

if (failures.length) {
  console.log(`CARRY-OVER CHECK FAILED (${failures.length} issue${failures.length === 1 ? '' : 's'}) on ${TARGET}:`);
  for (const f of failures) console.log('  - ' + f);
  process.exit(1);
}

console.log(`CARRY-OVER CHECK PASSED (${manifest.files.length} carried files + daily/measured invariants + icon allowlist) on ${TARGET}`);
process.exit(0);
