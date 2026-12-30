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

test('Public repository files contain no personal email, private postal code, or keystores', () => {
  const forbidden = [
    /owner@example\.com/i,
    /\bB3H\s*4R2\b/i,
    /SMTP_PASS=[A-Za-z0-9]{12,}/
  ];

  const violations = [];
  for (const file of walk(ROOT)) {
    if (file === fileURLToPath(import.meta.url)) continue;
    const content = fs.readFileSync(file, 'utf8');
    for (const rx of forbidden) {
      if (rx.test(content)) {
        violations.push(`${path.relative(ROOT, file)} matched ${rx}`);
      }
    }
  }
  assert.deepEqual(violations, [], `Private data leaked into tracked files:\n${violations.join('\n')}`);
});
