import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const WWW = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'app', 'www');

function loadBrowserScript(file, extraGlobals = {}) {
  const ctx = { console, Date, Math, Array, Object, Number, String, Boolean, Set, Map, JSON, RegExp, ...extraGlobals };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.runInNewContext(fs.readFileSync(path.join(WWW, file), 'utf8'), ctx, { filename: file });
  return ctx;
}

const { PDRChart } = loadBrowserScript('chart.js');
const { PDRScamGuard } = loadBrowserScript('scam-guard.js');
const mem = new Map();
const { PDRNotes } = loadBrowserScript('notes.js', {
  localStorage: {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v))
  }
});

test('PDRChart filters 5-year vs 1-year windows and computes low, median, high, and drop cadence', () => {
  const history = [
    { at: '2022-07-12T12:00:00Z', price: 169.99, isOnSale: true },
    { at: '2022-11-25T12:00:00Z', price: 159.99, isOnSale: true },
    { at: '2023-03-10T12:00:00Z', price: 219.99 },
    { at: '2023-11-24T12:00:00Z', price: 154.99, isOnSale: true },
    { at: '2024-06-01T12:00:00Z', price: 219.99 },
    { at: '2024-11-29T12:00:00Z', price: 164.99, isOnSale: true },
    { at: '2025-05-01T12:00:00Z', price: 219.99 },
    { at: '2026-12-30T12:00:00Z', price: 219.99 }
  ];
  const now = Date.parse('2026-12-30T18:00:00Z');
  const fiveYear = PDRChart.filterByRange(history, '5Y', now);
  assert.equal(fiveYear.length, 8);

  const stats = PDRChart.computeStats(fiveYear, 185);
  assert.equal(stats.low, 154.99);
  assert.equal(stats.lowDate, '2023-11-24');
  assert.equal(stats.high, 219.99);
  assert.ok(stats.avgDropDays > 100 && stats.avgDropDays < 500);
});

test('PDRChart.parseHistoryCsv parses CamelCamelCamel / spreadsheet CSV rows cleanly', () => {
  const csv = `Date, Price, Notes
2022-07-12, $169.99, Prime Day sale
2023-11-24, 154.99, Black Friday clearance
2026-12-30, 219.99, regular`;
  const pts = PDRChart.parseHistoryCsv(csv);
  assert.equal(pts.length, 3);
  assert.equal(pts[0].price, 169.99);
  assert.equal(pts[0].isOnSale, true);
  assert.equal(pts[1].isClearance, true);
  assert.equal(pts[2].price, 219.99);
});

test('Offline PDRScamGuard catches "$180 -> $45" generic immersion blender fake anchor', () => {
  const res = PDRScamGuard.audit({
    title: 'UltraChef 1200W Immersion Blender',
    claimedRegularPrice: 180,
    currentPrice: 45
  });
  assert.equal(res.verdict, 'FAKE_MSRP_ANCHOR');
  assert.equal(res.claimedDiscountPct, 75);
});

test('PDRNotes stores, marks synced, merges autopilot replies, and counts unseen replies', () => {
  mem.clear();

  const n = PDRNotes.add('Track Kirkland olive oil per litre', 'watchlist');
  assert.ok(n && n.id);
  assert.equal(PDRNotes.unsynced().length, 1);

  PDRNotes.markSynced([n.id]);
  assert.equal(PDRNotes.unsynced().length, 0);

  PDRNotes.mergeReplies([{ id: n.id, handled: true, reply: 'Added per-litre calculator in v0.1.2!' }]);
  assert.equal(PDRNotes.unseenReplyCount(), 1);

  PDRNotes.markRepliesSeen();
  assert.equal(PDRNotes.unseenReplyCount(), 0);

  const edited = PDRNotes.update(n.id, 'Track Kirkland olive oil per 100 mL');
  assert.equal(edited.text, 'Track Kirkland olive oil per 100 mL');
  assert.equal(edited.synced, false);
  assert.equal(PDRNotes.unsynced().length, 1);
});

test('PDRChart separates 3M, 1Y, 3Y, and 5Y ranges distinctly and builds flat step points instead of diagonal slopes', () => {
  const history = [
    { at: '2022-07-12T12:00:00Z', price: 169.99, isOnSale: true },
    { at: '2023-03-10T12:00:00Z', price: 214.99 },
    { at: '2024-11-29T12:00:00Z', price: 164.99, isOnSale: true },
    { at: '2025-05-01T12:00:00Z', price: 219.99 },
    { at: '2026-12-30T12:00:00Z', price: 219.99 }
  ];
  const now = Date.parse('2026-12-30T18:00:00Z');
  const m3 = PDRChart.filterByRange(history, '3M', now);
  const y3 = PDRChart.filterByRange(history, '3Y', now);
  const y5 = PDRChart.filterByRange(history, '5Y', now);

  assert.equal(m3.length, 2);
  assert.equal(m3[0].isBoundaryCarry, true);
  assert.equal(m3[0].price, 219.99);
  assert.ok(y3.length < y5.length);

  const steps = PDRChart.buildStepPoints([
    { ts: 1000, price: 219.99 },
    { ts: 2000, price: 164.99 }
  ], 3000);
  assert.deepEqual(JSON.parse(JSON.stringify(steps)), [
    { ts: 1000, price: 219.99 },
    { ts: 2000, price: 219.99 },
    { ts: 2000, price: 164.99 },
    { ts: 3000, price: 164.99 }
  ]);

  const html = fs.readFileSync(path.join(WWW, 'index.html'), 'utf8');
  assert.equal(/quick-prompt/.test(html), false);
});
