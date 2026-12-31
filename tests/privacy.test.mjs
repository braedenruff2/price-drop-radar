import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IGNORE_DIRS = new Set(['.git', 'node_modules', 'data', 'reports', 'build', 'dist']);
const IGNORE_FILES = new Set(['.env']);

function walk(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (IGNORE_DIRS.has(entry.name)) continue;
      walk(path.join(dir, entry.name), acc);
    } else {
      if (IGNORE_FILES.has(entry.name) || entry.name.endsWith('.keystore') || entry.name.endsWith('.jks')) continue;
      acc.push(path.join(dir, entry.name));
    }
  }
  return acc;
}

// Never write real personal values in this file: it is public too. The owner's real values are
// read from the untracked .env when it exists; the general patterns below also work on GitHub.
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/gi;
const EMAIL_OK = /@(?:[\w-]+\.)*(?:example\.(?:com|org|net)|users\.noreply\.github\.com)$|^noreply@/i;
const POSTAL = /\b[ABCEGHJ-NPRSTVXY]\d[A-Z][ -]?\d[A-Z]\d\b/g;
const POSTAL_OK = new Set(['B3H4R2', 'A1A1A1']); // placeholders used in examples
const squash = (v) => v.toLowerCase().replace(/[\s-]/g, '');

function privateValues() {
  const file = path.join(ROOT, '.env');
  if (!fs.existsSync(file)) return [];
  const env = Object.fromEntries(
    fs.readFileSync(file, 'utf8').split(/\r?\n/).map((l) => l.match(/^(\w+)=(.*)$/)).filter(Boolean)
      .map((m) => [m[1], m[2].trim().replace(/^["']|["']$/g, '')])
  );
  return ['ALERT_TO_EMAIL', 'SMTP_USER', 'SMTP_PASS', 'DEFAULT_ZIP_CODE']
    .map((name) => [name, env[name] || ''])
    .filter(([, v]) => v.length >= 6 && !EMAIL_OK.test(v) && !POSTAL_OK.has(squash(v).toUpperCase()));
}

/** Names the kind of leak only, so a failing test never prints the private value. */
export function findLeaks(content, secrets = []) {
  const leaks = [];
  if ((content.match(EMAIL) || []).some((e) => !EMAIL_OK.test(e))) leaks.push('an email address');
  if ((content.match(POSTAL) || []).some((p) => !POSTAL_OK.has(squash(p).toUpperCase()))) leaks.push('a postal code');
  if (/SMTP_PASS=[A-Za-z0-9]{12,}/.test(content)) leaks.push('an email password');
  const flat = squash(content);
  for (const [name, value] of secrets) if (flat.includes(squash(value))) leaks.push(`the private ${name}`);
  return leaks;
}

test('Public repository files contain no personal email, private postal code, or passwords', () => {
  const secrets = privateValues();
  const violations = walk(ROOT)
    .filter((file) => path.basename(file) !== 'package-lock.json')
    .flatMap((file) => findLeaks(fs.readFileSync(file, 'utf8'), secrets).map((l) => `${path.relative(ROOT, file)} contains ${l}`));
  assert.deepEqual(violations, [], `Private data in files that would be published:\n${violations.join('\n')}`);
});

test('the privacy check catches leaks and allows placeholders', () => {
  assert.deepEqual(findLeaks(['someone', 'mail.test'].join('@')), ['an email address']);
  assert.deepEqual(findLeaks(['K1A', '0B1'].join(' ')), ['a postal code']);
  assert.deepEqual(findLeaks('key: abcd efgh', [['SMTP_PASS', 'abcdefgh']]), ['the private SMTP_PASS']);
  assert.deepEqual(findLeaks('you@example.com B3H 4R2'), []);
});
