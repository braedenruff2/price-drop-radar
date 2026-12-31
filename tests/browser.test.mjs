import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { findBrowser, launchBrowser } from '../src/services/browser.js';
import { checkFlyers, flyerDate, matchesTerm, meetsTarget, normalizeFlyerItem, parseFlippSearch, searchTermsFor } from '../src/services/flyerService.js';

const NOW = new Date('2026-12-31T14:00:00Z');
const deal = (o = {}) => ({
  merchant_name: 'Sobeys', name: 'Fresh Chicken Thighs', current_price: 4.99, pre_price_text: null, post_price_text: '/lb',
  original_price: null, valid_from: '2026-12-31T05:00:00+00:00', valid_to: '2027-01-07T04:59:59+00:00', ...o
});

test('search terms come from keywords, else the name', () => {
  assert.deepEqual(searchTermsFor({ keyword: 'diapers| huggies ', name: 'x' }), ['diapers', 'huggies']);
  assert.deepEqual(searchTermsFor({ keyword: '', name: 'Massage chair' }), ['Massage chair']);
});

test('matching ignores plurals and brand spelling but drops unrelated results', () => {
  assert.ok(matchesTerm('bananas', 'Sobeys Banana'));
  assert.ok(matchesTerm("president's choice wipes", 'Our PC® Lavender Baby Wipes'));
  assert.ok(!matchesTerm('chicken breast', 'Sobeys Minced Turkey'));
  assert.ok(!matchesTerm('moca 2.5', 'Mocha 250 g'));
});

test('flyer dates end on the printed day', () => {
  assert.equal(flyerDate('2027-01-07T04:59:59+00:00'), '2027-01-06');
  assert.equal(flyerDate(null), null);
});

test('prices: per-lb, multi-buy, missing, and not started yet', () => {
  assert.equal(normalizeFlyerItem(deal(), NOW).perLb, true);
  assert.equal(normalizeFlyerItem(deal({ post_price_text: 'lb $8.80/kg' }), NOW).perLb, true);
  assert.equal(normalizeFlyerItem(deal({ post_price_text: '/100 g' }), NOW).perLb, false);
  assert.equal(normalizeFlyerItem(deal({ current_price: 12, pre_price_text: '2/' }), NOW).priceEach, 6);
  assert.equal(normalizeFlyerItem(deal({ current_price: null }), NOW).price, null);
  assert.equal(normalizeFlyerItem(deal({ valid_from: '2027-01-01T05:00:00+00:00' }), NOW).startsLater, true);
});

test('targets are only compared like for like', () => {
  const item = { name: 'Chicken (/lb)', targetPrice: 4.99 };
  assert.equal(meetsTarget(item, normalizeFlyerItem(deal(), NOW)), true);
  assert.equal(meetsTarget(item, normalizeFlyerItem(deal({ current_price: 6 }), NOW)), false);
  assert.equal(meetsTarget(item, normalizeFlyerItem(deal({ post_price_text: 'each' }), NOW)), null);
  assert.equal(meetsTarget({ name: 'Baby wipes', targetPrice: 5.5 }, normalizeFlyerItem(deal(), NOW)), null);
});

test('expired and duplicate flyer items are dropped', () => {
  const body = JSON.stringify({ items: [deal(), deal(), deal({ valid_to: '2026-12-30T04:59:59+00:00', name: 'Old Chicken Thighs' })], ecom_items: [] });
  assert.equal(parseFlippSearch(body, 'chicken thighs', NOW).flyer.length, 1);
});

test('a blocked search is reported, never shown as "no deals", and the browser is closed', async () => {
  let closed = false;
  const page = { open: async () => ({ status: 403, html: 'Access Denied', captured: [] }), close: async () => {} };
  const report = await checkFlyers({
    items: [{ id: 'a', name: 'Bananas', keyword: 'bananas' }], postalCode: 'X', now: NOW,
    launch: async () => ({ newPage: async () => page, close: async () => { closed = true; } })
  });
  assert.match(report.items[0].problems[0], /blocked/);
  assert.ok(closed);
});

test('a search that fails once is retried', async () => {
  let calls = 0;
  const page = {
    open: async () => (++calls === 1
      ? { status: 200, html: '', captured: [] }
      : { status: 200, html: '', captured: [{ status: 200, body: JSON.stringify({ items: [deal()] }) }] })
  };
  const report = await checkFlyers({
    items: [{ id: 'a', name: 'Chicken (/lb)', keyword: 'chicken thighs', targetPrice: 4.99 }], postalCode: 'X', now: NOW, retryDelayMs: 1,
    launch: async () => ({ newPage: async () => page, close: async () => {} })
  });
  assert.equal(calls, 2);
  assert.deepEqual(report.items[0].problems, []);
  assert.equal(report.items[0].flyer[0].meetsTarget, true);
});

test('real background browser runs a page and captures its data', { skip: process.platform !== 'win32' || !findBrowser() }, async () => {
  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/items/search')) {
      res.setHeader('content-type', 'application/json');
      res.end('{"items":[]}');
    } else {
      res.setHeader('content-type', 'text/html');
      res.end('<title>T</title><body><p id=p>x</p><script>fetch("/items/search?q=1").then(r=>r.json()).then(()=>{p.textContent="ready"})</script>');
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    const res = await page.open(`http://127.0.0.1:${server.address().port}/`, { captureUrl: /\/items\/search\?/ });
    assert.equal(res.status, 200);
    assert.equal(res.title, 'T');
    assert.match(res.text, /ready/);
    assert.equal(res.captured[0].body, '{"items":[]}');
  } finally {
    await browser.close();
    server.close();
  }
});
