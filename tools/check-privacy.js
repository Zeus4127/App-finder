#!/usr/bin/env node
/* Privacy scanner for App Finder published files (including inside archives and image metadata).
   Requires an external private-words file OUTSIDE the published repository and FAILS SAFELY
   (exit 2) if that file is missing, empty, unreadable, or placed inside the scanned repo.
   Leaves honest C2PA content-credentials metadata alone unless it holds personal details.
   Usage: node tools/check-privacy.js [siteDir] --words <externalWordsFile>
          (or set environment variable AF_PRIVACY_WORDS) */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const args = process.argv.slice(2);
let targetArg = null;
let wordsArg = process.env.AF_PRIVACY_WORDS || '';

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--words' && i + 1 < args.length) {
    wordsArg = args[++i];
  } else if (!args[i].startsWith('-') && !targetArg) {
    targetArg = args[i];
  }
}

const TARGET = path.resolve(targetArg || path.join(__dirname, '..'));

function failSafe(msg) {
  console.error('PRIVACY CHECK BLOCKED (fail-safe): ' + msg);
  process.exit(2);
}

if (!wordsArg) {
  failSafe('No external private-words file provided. Pass --words <path> or set AF_PRIVACY_WORDS outside the published repo.');
}

const WORDS_PATH = path.resolve(wordsArg);
const relWords = path.relative(TARGET, WORDS_PATH);
if (!relWords.startsWith('..') && !path.isAbsolute(relWords)) {
  failSafe('Private-words file MUST live outside the published repository (' + TARGET + ').');
}

if (!fs.existsSync(WORDS_PATH) || !fs.statSync(WORDS_PATH).isFile()) {
  failSafe('External private-words file not found: ' + WORDS_PATH);
}

let rawWords = '';
try {
  rawWords = fs.readFileSync(WORDS_PATH, 'utf8');
} catch (e) {
  failSafe('Could not read private-words file: ' + e.message);
}

const terms = rawWords
  .split(/\r?\n/)
  .map(l => l.trim())
  .filter(l => l && !l.startsWith('#'))
  .map((t, idx) => ({ idx: idx + 1, raw: t.toLowerCase(), norm: t.toLowerCase().replace(/[^a-z0-9]+/g, '') }))
  .filter(t => t.raw.length >= 3);

if (!terms.length) {
  failSafe('External private-words file contains 0 usable terms.');
}

// Escape regex special characters
function escRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const termMatchers = terms.map(t => {
  const isWord = /^[a-z0-9]+$/i.test(t.raw);
  const re = isWord ? new RegExp('(?:^|[^a-z0-9])' + escRe(t.raw) + '(?:$|[^a-z0-9])', 'i') : new RegExp(escRe(t.raw), 'i');
  const rev = t.norm.split('').reverse().join('');
  return { idx: t.idx, re, norm: t.norm, rev };
});

const LOCAL_PATH_RE = /(?:[A-Za-z]:\\(?:Users|Projects|My Drive|Documents|Desktop|OneDrive)\\|\/Users\/[A-Za-z0-9._-]+\/|\/home\/[A-Za-z0-9._-]+\/)/i;

const findings = [];
function report(file, layer, reason) {
  findings.push({ file, layer, reason });
}

function decodeLayers(text) {
  const out = [{ layer: 'plain', text }];
  // URL decode if %XX present
  if (/%[0-9a-fA-F]{2}/.test(text)) {
    try {
      const u = text.replace(/(?:%[0-9a-fA-F]{2})+/g, m => {
        try { return decodeURIComponent(m); } catch (_) { return m; }
      });
      if (u !== text) out.push({ layer: 'url-decoded', text: u });
    } catch (_) {}
  }
  // Hex & unicode escapes
  if (/\\x[0-9a-fA-F]{2}|\\u[0-9a-fA-F]{4}/.test(text)) {
    const hu = text
      .replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
    if (hu !== text) out.push({ layer: 'escape-decoded', text: hu });
  }
  // HTML numeric entities
  if (/&#(?:x[0-9a-fA-F]+|\d+);/.test(text)) {
    const he = text
      .replace(/&#x([0-9a-fA-F]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(parseInt(d, 10)));
    if (he !== text) out.push({ layer: 'html-entity', text: he });
  }
  return out;
}

const CUSTOM_ALPHA = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+/=';
function customB64(s) {
  let out = '';
  for (let bc = 0, bs = 0, buf, i = 0; (buf = s.charAt(i++)); ) {
    const idx = CUSTOM_ALPHA.indexOf(buf);
    if (~idx) {
      bs = bc % 4 ? bs * 64 + idx : idx;
      if (bc++ % 4) out += String.fromCharCode(255 & (bs >> ((-2 * bc) & 6)));
    }
  }
  return out;
}

function scanText(file, text, opts) {
  const isAppJs = opts && opts.isAppJs;
  const skipRev = opts && opts.skipRev;
  for (const item of decodeLayers(text)) {
    if (LOCAL_PATH_RE.test(item.text)) {
      report(file, item.layer, 'local-path-leak');
    }
    if (!isAppJs) {
      for (const tm of termMatchers) {
        if (tm.re.test(item.text)) {
          report(file, item.layer, 'private-term#' + tm.idx);
        }
      }
      if (!skipRev) {
        const words = item.text.toLowerCase().match(/[a-z0-9]{4,}/g) || [];
        for (const w of words) {
          for (const tm of termMatchers) {
            if (tm.rev.length >= 4 && w === tm.rev) {
              report(file, item.layer + ':reversed', 'private-term#' + tm.idx);
            }
          }
        }
      }
    }
  }

  // Scan Base64-like tokens (1-layer standard + 2-layer custom for app.js)
  const b64s = text.match(/[A-Za-z0-9+/]{8,180}={0,2}/g) || [];
  const seenTok = new Set();
  for (const tok of b64s) {
    if (seenTok.has(tok)) continue;
    seenTok.add(tok);
    try {
      const d1 = Buffer.from(tok, 'base64').toString('utf8');
      if (/^[\x20-\x7E\r\n\t]{4,}$/.test(d1)) {
        for (const tm of termMatchers) {
          if (tm.re.test(d1)) report(file, 'base64', 'private-term#' + tm.idx);
        }
      }
    } catch (_) {}
    if (isAppJs) {
      const c1 = customB64(tok);
      if (/^[\x20-\x7E\r\n\t]{4,}$/.test(c1)) {
        for (const tm of termMatchers) {
          if (tm.re.test(c1)) report(file, 'appjs-b64-1', 'private-term#' + tm.idx);
        }
        const c2 = customB64(c1);
        if (/^[\x20-\x7E\r\n\t]{4,}$/.test(c2)) {
          for (const tm of termMatchers) {
            if (tm.re.test(c2)) report(file, 'appjs-b64-2', 'private-term#' + tm.idx);
          }
        }
      }
    }
  }
}

function scanPng(file, buf) {
  if (buf.length < 8 || buf.readUInt32BE(0) !== 0x89504e47) return;
  let off = 8;
  while (off + 12 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.slice(off + 4, off + 8).toString('ascii');
    if (off + 12 + len > buf.length) break;
    if (type !== 'IHDR' && type !== 'IDAT' && type !== 'IEND' && type !== 'PLTE' && type !== 'tRNS' && type !== 'gAMA' && type !== 'pHYs' && type !== 'sRGB' && type !== 'cHRM' && type !== 'bKGD') {
      let data = buf.slice(off + 8, off + 8 + len);
      // Inflate zTXt if present
      if (type === 'zTXt') {
        const zIdx = data.indexOf(0);
        if (zIdx >= 0 && zIdx + 2 < data.length) {
          try { data = zlib.inflateSync(data.slice(zIdx + 2)); } catch (_) {}
        }
      }
      const printable = data.toString('utf8').replace(/[^\x20-\x7E]+/g, ' ');
      scanText(file + ' [PNG:' + type + ']', printable, { skipRev: true });
    }
    off += 12 + len;
  }
}

function scanWebp(file, buf) {
  if (buf.length < 12 || buf.slice(0, 4).toString('ascii') !== 'RIFF' || buf.slice(8, 12).toString('ascii') !== 'WEBP') return;
  let off = 12;
  while (off + 8 <= buf.length) {
    const type = buf.slice(off, off + 4).toString('ascii');
    const len = buf.readUInt32LE(off + 4);
    if (off + 8 + len > buf.length) break;
    if (type === 'EXIF' || type === 'XMP ') {
      const printable = buf.slice(off + 8, off + 8 + len).toString('utf8').replace(/[^\x20-\x7E]+/g, ' ');
      scanText(file + ' [WEBP:' + type.trim() + ']', printable, { skipRev: true });
    }
    off += 8 + len + (len % 2);
  }
}

function parseZipEntries(buf) {
  const entries = [];
  // Locate End of Central Directory (PK\x05\x06)
  let eocd = -1;
  const minOff = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOff; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return entries;
  const cdCount = buf.readUInt16LE(eocd + 10);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  let pos = cdOffset;
  for (let n = 0; n < cdCount && pos + 46 <= buf.length; n++) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) break;
    const method = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOff = buf.readUInt32LE(pos + 42);
    const name = buf.slice(pos + 46, pos + 46 + nameLen).toString('utf8');
    let data = null;
    if (localOff + 30 <= buf.length && buf.readUInt32LE(localOff) === 0x04034b50) {
      const lNameLen = buf.readUInt16LE(localOff + 26);
      const lExtraLen = buf.readUInt16LE(localOff + 28);
      const dataStart = localOff + 30 + lNameLen + lExtraLen;
      const slice = buf.slice(dataStart, dataStart + compSize);
      try {
        if (method === 0) data = slice;
        else if (method === 8) data = zlib.inflateRawSync(slice);
      } catch (_) {}
    }
    entries.push({ name, data });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function scanBuffer(rel, buf) {
  const ext = path.extname(rel).toLowerCase();
  // Always check filename itself
  for (const tm of termMatchers) {
    if (tm.re.test(rel)) report(rel, 'filename', 'private-term#' + tm.idx);
  }
  if (ext === '.png') {
    scanPng(rel, buf);
  } else if (ext === '.webp') {
    scanWebp(rel, buf);
  } else if (ext === '.apk' || ext === '.zip') {
    const entries = parseZipEntries(buf);
    for (const ent of entries) {
      const innerName = rel + '!' + ent.name;
      for (const tm of termMatchers) {
        if (tm.re.test(ent.name)) report(innerName, 'archive-entry-name', 'private-term#' + tm.idx);
      }
      if (ent.data) {
        const iExt = path.extname(ent.name).toLowerCase();
        if (iExt === '.png') scanPng(innerName, ent.data);
        else if (iExt === '.webp') scanWebp(innerName, ent.data);
        else if (/\.(html?|js|css|json|txt|xml|mf|sf|properties|md)$/i.test(ent.name)) {
          scanText(innerName, ent.data.toString('utf8'), { isAppJs: false, skipRev: true });
        }
      }
    }
  } else if (/\.(html?|js|css|json|md|txt|webmanifest|svg|xml|yml|yaml)$/i.test(ext) || !ext) {
    const txt = buf.toString('utf8');
    if ((rel === 'af-alt-index.js' || rel === 'af-fix.js') && /\batob\s*\(/.test(txt)) {
      report(rel, 'code-rule', 'forbidden-atob-obfuscation');
    }
    scanText(rel, txt, { isAppJs: rel === 'app.js' });
  }
}

function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === '.git' || ent.name === 'node_modules') continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const files = walk(TARGET);
for (const fp of files) {
  const rel = path.relative(TARGET, fp).replace(/\\/g, '/');
  scanBuffer(rel, fs.readFileSync(fp));
}

// Deduplicate findings
const uniq = [];
const seen = new Set();
for (const f of findings) {
  const k = f.file + '|' + f.layer + '|' + f.reason;
  if (!seen.has(k)) { seen.add(k); uniq.push(f); }
}

if (uniq.length) {
  console.log(`PRIVACY CHECK FAILED (${uniq.length} finding${uniq.length === 1 ? '' : 's'} across ${files.length} files, ${terms.length} external terms) on ${TARGET}:`);
  for (const f of uniq.slice(0, 60)) {
    console.log(`  - ${f.file} [${f.layer}] (${f.reason})`);
  }
  if (uniq.length > 60) console.log(`  ... and ${uniq.length - 60} more`);
  process.exit(1);
}

console.log(`PRIVACY CHECK PASSED (${files.length} files scanned including archives & image metadata, ${terms.length} external terms, 0 leaks) on ${TARGET}`);
process.exit(0);
