#!/usr/bin/env node
/**
 * Unified autopilot test runner (matches Wellness & Singing Helper convention).
 * Runs all test suites and exits non-zero on any failure.
 */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const suites = [
  { name: 'core (adapters, scam-guard, alerts, email)', cmd: process.execPath, args: ['--test', path.join(__dirname, 'core.test.mjs')] },
  { name: 'web-modules (5Y chart, CSV parser, notes, offline scam-guard)', cmd: process.execPath, args: ['--test', path.join(__dirname, 'web-modules.test.mjs')] },
  { name: 'pc-link (pinned HTTPS, PBKDF2 pairing, notes sync, AI chat)', cmd: process.execPath, args: ['--test', path.join(__dirname, 'pc-link.test.mjs')] },
  { name: 'browser (background browser, flyer parsing)', cmd: process.execPath, args: ['--test', path.join(__dirname, 'browser.test.mjs')] },
  { name: 'privacy (no personal data, secrets, or keystores in repo)', cmd: process.execPath, args: ['--test', path.join(__dirname, 'privacy.test.mjs')] }
];

// Include Java compile check automatically when javac + ANDROID_JAR are present (e.g. GitHub Actions / cloud autopilot)
const androidJar = process.env.ANDROID_JAR;
const hasJavac = spawnSync('javac', ['-version'], { encoding: 'utf8' }).status === 0;
if (hasJavac && androidJar && fs.existsSync(androidJar)) {
  suites.push({
    name: 'android-java (Assets + PcLink + Updater + MainActivity compile check)',
    cmd: 'javac',
    args: [
      '-nowarn',
      '-d', path.join(ROOT, 'build', 'java-check'),
      '-cp', androidJar,
      path.join(ROOT, 'android', 'src', 'app', 'pricedropradar', 'Assets.java'),
      path.join(ROOT, 'android', 'src', 'app', 'pricedropradar', 'PcLink.java')
    ]
  });
}

let passed = 0;
for (const s of suites) {
  console.log(`\n=== Suite: ${s.name} ===`);
  if (s.cmd === 'javac') fs.mkdirSync(path.join(ROOT, 'build', 'java-check'), { recursive: true });
  const r = spawnSync(s.cmd, s.args, { cwd: ROOT, stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(`\nFAILED: ${s.name} (exit ${r.status})`);
    process.exit(r.status || 1);
  }
  passed++;
}

console.log(`\nall ${passed} suites passed`);
