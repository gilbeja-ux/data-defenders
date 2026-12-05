#!/usr/bin/env node
'use strict';
// THE FREE WEB BUILD FOR itch.io (Gil, 2026-12-05: "make the free itch build").
//
//   npm run itch                 build, stage itch-build/, check it against itch's HTML5 rules
//   npm run itch -- --push       …then `butler push` it (needs butler and `butler login` once)
//
// The game is already a web page: `npm run build` stages dist/ (src/ minus NEVER_SHIP,
// stamped with the version), the same folder Capacitor wraps. itch.io serves an HTML5
// upload from its own CDN inside an iframe, so this script only COPIES dist/ to
// itch-build/ and proves the copy will play there before anything is uploaded:
//   · index.html at the root (itch opens the root, case-sensitively)
//   · at most 1,000 files, 500 MB in all, 200 MB a file, 240 characters a path
//   · no root-absolute URL in the html or the scripts (`/x` breaks under itch's subfolder)
// The page itself (Kind = HTML, the viewport, the fullscreen button, the copy) is made by
// hand on itch.io once; docs/ITCH-PAGE.md has every setting and the text to paste.
//
// What the web build already does on its own, checked 2026-12-05:
//   · leaderboards: the edge functions answer any origin (CORS *), and an anonymous
//     Supabase identity is minted per browser exactly as on a phone
//   · play statistics: a stamped build on a real host reports as channel 'web', and
//     flow.boot carries host 'itch' (34-telemetry.js, telHost) so itch players can be
//     told apart without a schema change
//   · the paywall is off (PAYWALL_ON = false) and the web has no store adapter to ask
//   · the service worker is network-first, so a new push is picked up on the next load
// The target: ITCH_TARGET=<user>/<game>, the lowercase page address (gil.itch.io/warp-vanguard
// → gil/warp-vanguard). The channel is `html5` forever; a rename would make a second file.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const out = path.join(root, 'itch-build');
const CHANNEL = 'html5';
const LIMIT = { files: 1000, total: 500 * 1024 * 1024, file: 200 * 1024 * 1024, path: 240 };

execFileSync(process.execPath, [path.join(__dirname, 'build.js')], { stdio: 'inherit', cwd: root });

fs.rmSync(out, { recursive: true, force: true });
// a plain read-and-write copy: fs.cpSync's native fast path is refused on some mounted
// folders (a synced or sandboxed checkout), and a game build is small enough not to care
(function copy(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isDirectory()) copy(a, b);
    else if (e.isFile()) fs.writeFileSync(b, fs.readFileSync(a));
  }
})(dist, out);

const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else files.push({ rel: path.relative(out, p).split(path.sep).join('/'), size: fs.statSync(p).size });
  }
})(out);

const problems = [];
if (!files.some(f => f.rel === 'index.html')) problems.push('no index.html at the root');
if (files.length > LIMIT.files) problems.push(files.length + ' files (itch takes at most ' + LIMIT.files + ')');
const total = files.reduce((a, f) => a + f.size, 0);
if (total > LIMIT.total) problems.push((total / 1048576).toFixed(0) + ' MB in all (limit 500 MB)');
for (const f of files) {
  if (f.size > LIMIT.file) problems.push(f.rel + ' is over 200 MB');
  if (f.rel.length > LIMIT.path) problems.push(f.rel + ' has a path over 240 characters');
}
// a root-absolute URL: src="/…", href="/…", fetch('/…'), url(/…) — but never "//host" or a regex
const ABS = /(?:\b(?:src|href)\s*=\s*["']\/(?!\/)|\bfetch\(\s*["']\/(?!\/)|\burl\(\s*["']?\/(?!\/))/;
for (const f of files) {
  if (!/\.(html|js|css)$/.test(f.rel)) continue;
  const text = fs.readFileSync(path.join(out, f.rel), 'utf8');
  const line = text.split('\n').findIndex(l => ABS.test(l));
  if (line >= 0) problems.push(f.rel + ':' + (line + 1) + ' uses a root-absolute URL');
}

const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
console.log('');
console.log('itch build ' + version + ': ' + files.length + ' files, ' + (total / 1048576).toFixed(1) + ' MB → itch-build/');
if (problems.length) {
  console.log('✗ itch would not play this:');
  for (const p of problems) console.log('   ' + p);
  process.exit(1);
}
console.log('✓ index.html at the root, inside every HTML5 limit, no root-absolute URLs');

const target = process.env.ITCH_TARGET || '';
const cmd = ['push', out, (target || '<user>/<game>') + ':' + CHANNEL, '--userversion', version];
if (!process.argv.includes('--push')) {
  console.log('\nTo upload:  ITCH_TARGET=<user>/<game> npm run itch -- --push');
  console.log('       or:  butler ' + cmd.join(' ').replace(out, 'itch-build'));
  process.exit(0);
}
if (!/^[a-z0-9_-]+\/[a-z0-9_-]+$/.test(target)) {
  console.error('✗ set ITCH_TARGET=<user>/<game>, the lowercase page address (the page must exist first)');
  process.exit(1);
}
execFileSync('butler', cmd, { stdio: 'inherit', cwd: root });
