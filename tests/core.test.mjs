import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { parseShopifyProductJson } from '../src/adapters/shopify.js';
import { parseProductHtml } from '../src/adapters/genericWeb.js';
import { parseDealFeedXml } from '../src/adapters/dealFeedRss.js';
import { detectBotBlock } from '../src/adapters/utils.js';
import { checkItemPrice } from '../src/adapters/index.js';
import { evaluateAlert } from '../src/services/alertEngine.js';
import { assessDealAuthenticity } from '../src/services/dealAuthenticity.js';
import { suggestWatchFromNaturalLanguage } from '../src/services/aiAssistant.js';
import { EmailService, renderAlertEmail } from '../src/services/emailService.js';
import { MonitorService } from '../src/services/monitorService.js';
import { StateStore } from '../src/storage/store.js';
import { getUnsupportedStores, matchStoreByUrl } from '../src/registry/stores.js';
import { createAppServer } from '../src/server.js';

function makeTempConfig() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdr-test-'));
  return {
    port: 0,
    checkIntervalMinutes: 0,
    defaultZipCode: '10001',
    dataDir: dir,
    stateFile: path.join(dir, 'state.json'),
    outboxDir: path.join(dir, 'outbox'),
    email: {
      mode: 'outbox',
      to: 'buyer@example.com',
      from: 'Alerts <alerts@example.com>',
      smtpHost: '',
      smtpPort: 587,
      smtpSecure: false,
      smtpUser: '',
      smtpPass: ''
    },
    apis: {
      krogerClientId: '',
      krogerClientSecret: '',
      bestBuyApiKey: '',
      ebayClientId: '',
      ebayClientSecret: ''
    }
  };
}

test('Shopify JSON parser detects compare_at_price sale and clearance tags', () => {
  const parsed = parseShopifyProductJson({
    product: {
      title: 'Winter Insulated Jacket',
      tags: 'outerwear, clearance, final-sale',
      variants: [{ id: 101, price: '59.99', compare_at_price: '129.99', available: true }]
    }
  });

  assert.equal(parsed.status, 'ok');
  assert.equal(parsed.currentPrice, 59.99);
  assert.equal(parsed.regularPrice, 129.99);
  assert.equal(parsed.isOnSale, true);
  assert.equal(parsed.isClearance, true);
  assert.equal(parsed.inStock, true);
});

test('Generic HTML parser extracts Schema.org JSON-LD, strikethrough regular price, and clearance badge', () => {
  const html = `
    <html>
      <head>
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@type": "Product",
            "name": "Trail Running Shoes",
            "offers": {
              "@type": "Offer",
              "price": "64.50",
              "priceCurrency": "USD",
              "availability": "https://schema.org/InStock"
            }
          }
        </script>
      </head>
      <body>
        <h1>Trail Running Shoes</h1>
        <span class="clearance-badge">Clearance Markdown</span>
        <del>$120.00</del>
      </body>
    </html>
  `;
  const parsed = parseProductHtml(html, 'https://example-shop.com/clearance/shoes');
  assert.equal(parsed.status, 'ok');
  assert.equal(parsed.title, 'Trail Running Shoes');
  assert.equal(parsed.currentPrice, 64.5);
  assert.equal(parsed.regularPrice, 120);
  assert.equal(parsed.isOnSale, true);
  assert.equal(parsed.isClearance, true);
});

test('Bot block detector identifies Cloudflare, PerimeterX, Akamai, and CAPTCHA walls honestly', () => {
  assert.equal(detectBotBlock(403, '<html>Press & Hold px-captcha</html>').blocked, true);
  assert.equal(detectBotBlock(403, '<html>Just a moment cf-turnstile</html>').blocked, true);
  assert.equal(detectBotBlock(403, '<html>Access Denied Reference #18.abc</html>').blocked, true);
  assert.equal(detectBotBlock(200, '<html>Enter the characters you see below</html>').blocked, true);
  assert.equal(detectBotBlock(200, '<html><body>$19.99</body></html>').blocked, false);
});

test('Deal feed RSS parser matches keywords, extracts price, and flags YMMV/clearance posts', () => {
  const xml = `
    <rss version="2.0"><channel>
      <item>
        <title>DeWalt 20V Drill Kit $79.99 - In-Store Clearance YMMV</title>
        <link>https://slickdeals.net/f/12345</link>
        <description>Found on clearance endcap for $79.99</description>
      </item>
      <item>
        <title>Unrelated USB Cable $5</title>
        <link>https://slickdeals.net/f/99999</link>
      </item>
    </channel></rss>
  `;
  const matches = parseDealFeedXml(xml, 'dewalt drill');
  assert.equal(matches.length, 1);
  assert.equal(matches[0].price, 79.99);
  assert.equal(matches[0].isClearance, true);
});

test('Store feasibility registry flags Costco, Trader Joes, Aldi, Walmart, Target as unable to determine sales reliably', async () => {
  const unsupported = getUnsupportedStores();
  const ids = unsupported.map((s) => s.id);
  for (const expected of ['costco', 'aldi', 'traderjoes', 'walmart', 'target', 'homedepot', 'offprice_tjx']) {
    assert.ok(ids.includes(expected), `Expected ${expected} in unsupported stores list`);
  }

  const costcoMatch = matchStoreByUrl('https://www.costco.com/item.html');
  assert.equal(costcoMatch.id, 'costco');
  assert.equal(costcoMatch.canDetermineSale, false);

  const checkResult = await checkItemPrice(
    { adapter: 'auto', url: 'https://www.costco.com/item.html', storeId: 'costco' },
    makeTempConfig()
  );
  assert.equal(checkResult.status, 'unsupported_store');
});

test('Alert engine triggers on drops/clearance, suppresses duplicates during cooldown, and re-alerts on deeper drops', () => {
  const baseItem = {
    name: 'Test Drill',
    currentPrice: 100,
    regularPrice: 100,
    targetPrice: 80,
    minDropPercent: 10,
    notifyOnSale: true,
    notifyOnClearance: true,
    lastAlertAt: null,
    lastAlertPrice: null,
    lastAlertType: null
  };

  // Trigger sale & target hit
  const first = evaluateAlert(baseItem, {
    status: 'ok',
    currentPrice: 75,
    regularPrice: 100,
    isOnSale: true,
    isClearance: false
  });
  assert.equal(first.shouldAlert, true);
  assert.equal(first.primaryType, 'target_hit');
  assert.equal(first.savingsDollars, 25);

  // Cooldown suppresses same price 1 hour later
  const now = new Date('2026-12-30T15:00:00Z');
  const alertedItem = {
    ...baseItem,
    currentPrice: 75,
    lastAlertAt: '2026-12-30T14:00:00Z',
    lastAlertPrice: 75,
    lastAlertType: 'target_hit'
  };
  const second = evaluateAlert(
    alertedItem,
    { status: 'ok', currentPrice: 75, regularPrice: 100, isOnSale: true, isClearance: false },
    { now, alertCooldownHours: 12 }
  );
  assert.equal(second.shouldAlert, false);
  assert.equal(second.suppressedByCooldown, true);

  // Upgrade to clearance bypasses cooldown
  const third = evaluateAlert(
    alertedItem,
    { status: 'ok', currentPrice: 55, regularPrice: 100, isOnSale: true, isClearance: true },
    { now, alertCooldownHours: 12 }
  );
  assert.equal(third.shouldAlert, true);
  assert.equal(third.primaryType, 'clearance');
});

test('End-to-end MonitorService + EmailService writes HTML preview and invokes SMTP transport when enabled', async () => {
  const config = makeTempConfig();
  config.email.mode = 'smtp';
  config.email.smtpHost = 'smtp.test.local';
  config.email.smtpUser = 'user';
  config.email.smtpPass = 'pass';

  const sentMails = [];
  const fakeTransportFactory = () => ({
    async sendMail(mail) {
      sentMails.push(mail);
      return { messageId: 'msg-123' };
    }
  });

  const store = new StateStore(config.stateFile);
  const emailService = new EmailService(config, fakeTransportFactory);
  const monitor = new MonitorService({ store, emailService, config });

  const item = store.addItem({
    name: 'Cordless Saw',
    adapter: 'demo',
    storeName: 'Demo Hardware',
    targetPrice: 90,
    demoState: { regularPrice: 140, currentPrice: 140, isOnSale: false, isClearance: false }
  });

  // Initial check at regular price -> no alert
  const initial = await monitor.checkOne(item.id);
  assert.equal(initial.emailRecord, null);
  assert.equal(sentMails.length, 0);

  // Simulate clearance drop -> alert + SMTP send + HTML preview
  const dropped = await monitor.simulateDemoDrop(item.id, { mode: 'clearance' });
  assert.ok(dropped.emailRecord);
  assert.equal(dropped.emailRecord.delivery, 'smtp_sent');
  assert.equal(sentMails.length, 1);
  assert.match(sentMails[0].subject, /CLEARANCE ALERT/);
  assert.ok(emailService.getOutboxHtml(dropped.emailRecord.id).includes('Cordless Saw'));
});

test('HTTP server API exposes overview, store registry, and URL feasibility lookup', async () => {
  const config = makeTempConfig();
  const { server } = createAppServer({ config, seed: true });
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();

  try {
    const overviewRes = await fetch(`http://127.0.0.1:${port}/api/overview`);
    assert.equal(overviewRes.status, 200);
    const overview = await overviewRes.json();
    assert.ok(overview.items.length >= 3);
    assert.ok(overview.storeStats.unsupported >= 10);

    const lookupRes = await fetch(
      `http://127.0.0.1:${port}/api/stores/lookup?url=${encodeURIComponent('https://www.traderjoes.com/home')}`
    );
    const lookup = await lookupRes.json();
    assert.equal(lookup.matched.id, 'traderjoes');
    assert.equal(lookup.matched.canDetermineSale, false);
  } finally {
    server.close();
  }
});

test('Fake-sale scam guard catches "$180 -> $45" generic immersion blender anchor markup and suppresses fake alert', () => {
  const audit = assessDealAuthenticity({
    title: 'ProMax Ultra 1200W Immersion Blender',
    currentPrice: 45,
    claimedRegularPrice: 180,
    history: []
  });
  assert.equal(audit.verdict, 'FAKE_MSRP_ANCHOR');
  assert.equal(audit.suppressSaleAlert, true);

  const evalResult = evaluateAlert(
    {
      name: 'ProMax Ultra 1200W Immersion Blender',
      currentPrice: null,
      regularPrice: null,
      targetPrice: null,
      minDropPercent: 10,
      notifyOnSale: true,
      notifyOnClearance: true,
      history: []
    },
    {
      status: 'ok',
      title: 'ProMax Ultra 1200W Immersion Blender',
      currentPrice: 45,
      regularPrice: 180,
      isOnSale: true,
      isClearance: false,
      source: 'schema_json_ld'
    }
  );
  assert.equal(evalResult.shouldAlert, false);
  assert.equal(evalResult.suppressedAsFakeSale, true);
});

test('Fake-sale scam guard uses observed price history median to catch perpetual fake "Was" prices', () => {
  const audit = assessDealAuthenticity({
    title: 'Random Brand Toaster Oven',
    currentPrice: 59.99,
    claimedRegularPrice: 199.99,
    history: [
      { price: 59.99 },
      { price: 61.99 },
      { price: 58.99 },
      { price: 59.99 }
    ]
  });
  assert.equal(audit.verdict, 'FAKE_MSRP_ANCHOR');
  assert.equal(audit.suppressSaleAlert, true);
});

test('Brand-free AI assistant builds realistic Canadian watch suggestions without needing an API key', async () => {
  const res = await suggestWatchFromNaturalLanguage('I want a good immersion blender', {
    defaultZipCode: 'A1A 1A1',
    ai: {}
  });
  assert.equal(res.provider, 'local_heuristic');
  assert.match(res.suggestion.keywords, /immersion blender/i);
  assert.ok(res.suggestion.suggestedTargetPriceCad < 80);
  assert.match(res.suggestion.scamWarning, /160|200|normal/i);
});

