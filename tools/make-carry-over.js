#!/usr/bin/env node
/* Generate tools/carry-over.json from the current verified repo state.
   - Normalizes line endings (CRLF/LF -> LF) before hashing so Windows and Unix clones match.
   - Daily-changing & measured files use mode:"invariants" (meaning/rules), never exact fingerprints.
   - Zero private words or old names anywhere in the manifest. */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(__dirname, 'carry-over.json');

function sha256Text(rel) {
  const normalized = fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  return crypto.createHash('sha256').update(Buffer.from(normalized, 'utf8')).digest('hex');
}

const SPECS = [
  { path: 'sw.js', mode: 'exact', role: 'Overwritten every daily scan — must carry into engine', must_contain: ['af-wave15-v5', 'af-fix.js?v=15e', 'free-apps.html', 'af-swaps.json', 'app-version.json', 'isValidData'] },
  { path: 'index.html', mode: 'exact', role: 'Overwritten by daily scan (reverted in 6d91021) — must carry into engine', must_contain: ['af-fix.css?v=15e', 'af-alt-index.js?v=15e', 'af-fix.js?v=15e'] },
  { path: 'my-apps.html', mode: 'exact', role: 'Overwritten by daily scan (reverted in 6d91021) — must carry into engine', must_contain: ['af-fix.css?v=15e', 'af-alt-index.js?v=15e', 'af-fix.js?v=15e'] },
  { path: 'ask.html', mode: 'exact', role: 'Overwritten by daily scan (reverted in 6d91021) — must carry into engine', must_contain: ['af-fix.css?v=15e', 'af-alt-index.js?v=15e', 'af-fix.js?v=15e'] },
  { path: 'all-apps.html', mode: 'exact', role: 'Overwritten by daily scan (reverted in 6d91021) — must carry into engine', must_contain: ['af-fix.css?v=15e', 'af-alt-index.js?v=15e', 'af-fix.js?v=15e'] },
  { path: 'get-app.html', mode: 'exact', role: 'Overwritten by daily scan (rewritten in 16d1060) — must carry into engine', must_contain: ['data-view="getapp"', 'id="status"', 'id="apkNotice"', 'af-fix.js?v=15e', 'Four pages in the app'], must_not_contain: ['Download for Android (2.8 MB)', 'Download for Android (2.9 MB)', 'All four pages'] },
  { path: 'free-apps.html', mode: 'exact', role: 'New page — add to engine output & deploy list', must_contain: ['id="afFreeRoot"', 'id="design"', 'id="designpanel"', 'af-fix.js?v=15e'] },
  { path: 'af-fix.css', mode: 'exact', role: 'Overwritten by daily scan (reverted in 6d91021) — must carry into engine', must_contain: ['min-width:44px', 'grid-column:1 / -1!important', '.af-copy-btn', '.af-coming-soon'] },
  { path: 'af-fix.js', mode: 'exact', role: 'Overwritten by daily scan (reverted in 6d91021) — must carry into engine', must_contain: ['statusUI', 'runHealth', 'hydrateGetApp', 'syncFreeUrl', 'data-copy-swap', 'cleanInstallMeta', 'cantLoadHtml'], must_not_contain: ['atob('] },
  { path: 'af-alt-index.js', mode: 'exact', role: 'Shared data/status layer — must carry into engine', must_contain: ['window.AF_STATUS', 'serverError', 'isValidData', 'parseAndValidate', 'tidyMine', 'tidyAsk', 'tidySite'], must_not_contain: ['atob('] },
  { path: 'af-swaps.json', mode: 'exact', role: 'Curated 100-app swap data file — add to engine output & deploy list', must_contain: ['A$469', 'A$39.99', 'US$19.80', 'https://flathub.org/apps/', 'https://wordpress.org/download/'], must_not_contain: ['flathub.org/api/v2/appstream/', 'api.wordpress.org/core/version-check/'] },
  { path: 'app-version.json', mode: 'invariants', role: 'Measured single source of truth — changes whenever tools/measure-apps.js runs; checked by meaning & rules', must_contain: ['"apps"', '"Quiet Flights"', '"appfinder-apk"'] },
  { path: 'data/my_apps.json', mode: 'invariants', role: 'Daily/measured data file — engine must sync from app-version.json and avoid "installs" wording', must_contain: ['"Quiet Flights"'], must_not_contain: ['1.2M installs'] },
  { path: 'data/site.json', mode: 'invariants', role: 'Daily data file — engine must keep "US App Store rating counts" label instead of "installs"', must_contain: ['US App Store rating counts'], must_not_contain: ['installs for a niche'] },
  { path: 'data/board.json', mode: 'invariants', role: 'Daily scan data file — checked for valid JSON, YYYY-MM-DD day, and non-empty items array' },
  { path: 'data/health.json', mode: 'invariants', role: 'Daily scan health file — checked for valid JSON and verdict field' },
  { path: 'data/ask_index.json', mode: 'invariants', role: 'Daily Ask index — checked for valid JSON and cards/facts arrays' },
  { path: 'tools/measure-apps.js', mode: 'exact', role: 'Measurement script for single-source app-version.json', must_contain: ['bytesToMb', 'syncMyApps', 'available'] },
  { path: 'tools/check-carry-over.js', mode: 'exact', role: 'Carry-over gate checker to run after every daily rebuild before push', must_contain: ['CARRY-OVER CHECK PASSED', 'UNEXPECTED_APP_ICON', 'readNormalized'] },
  { path: 'tools/make-carry-over.js', mode: 'exact', role: 'Manifest generator for carry-over.json', must_contain: ['carry-over.json', 'allowed_app_icons', 'sha256Text'] },
  { path: 'tools/check-privacy.js', mode: 'exact', role: 'External-wordlist privacy scanner (fails safely when external list is missing)', must_contain: ['PRIVACY CHECK BLOCKED', 'PRIVACY CHECK PASSED', 'parseZipEntries'] }
];

const files = SPECS.map(s => Object.assign({}, s, s.mode === 'exact' ? { sha256: sha256Text(s.path) } : {}));
const manifest = {
  generated_at: new Date().toISOString().slice(0, 10),
  base_commit: 'dd52f68929d234a45b5c4efc88e8c470a3de8192',
  allowed_app_icons: ['app-bargain-finder.png', 'app-quiet-flights.png', 'app-survive-offline.png'],
  canonical_app_names: {
    'appfinder-apk': 'App Finder (phone app)',
    'survive-offline': 'Survive Offline',
    'bargain-finder': 'Bargain Finder',
    'quiet-flights': 'Quiet Flights'
  },
  files
};
fs.writeFileSync(OUT, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
console.log('Wrote ' + OUT + ' with ' + files.length + ' carried files.');
