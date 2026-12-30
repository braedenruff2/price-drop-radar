import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { getConfig, PROJECT_ROOT } from './config.js';
import { StateStore } from './storage/store.js';
import { EmailService, renderAlertEmail } from './services/emailService.js';
import { MonitorService } from './services/monitorService.js';
import {
  auditDealWithAi,
  getAiStatus,
  suggestWatchFromNaturalLanguage
} from './services/aiAssistant.js';
import {
  STORE_REGISTRY,
  TECHNICAL_FEASIBILITY_ISSUES,
  getStoreById,
  matchStoreByUrl
} from './registry/stores.js';
import { seedInitialDataIfEmpty } from './seed.js';

const PUBLIC_DIR = path.join(PROJECT_ROOT, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml'
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error('Request body too large'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

export function createAppServer({ config = getConfig(), fetcher = undefined, seed = true } = {}) {
  const store = new StateStore(config.stateFile);
  if (seed) {
    seedInitialDataIfEmpty(store);
  }
  const emailService = new EmailService(config);
  const monitor = new MonitorService({ store, emailService, config, fetcher });

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const pathname = urlObj.pathname;
      const method = req.method || 'GET';

      // --- API Routes ---
      if (pathname === '/api/overview' && method === 'GET') {
        const items = store.listItems();
        const alerts = store.listAlerts(40);
        const outbox = emailService.listOutbox(30);
        const supportedCount = STORE_REGISTRY.filter((s) => s.canDetermineSale).length;
        const unsupportedCount = STORE_REGISTRY.filter((s) => !s.canDetermineSale).length;
        return sendJson(res, 200, {
          items,
          alerts,
          outbox,
          settings: store.getSettings(),
          emailStatus: emailService.getStatus(),
          scheduler: {
            intervalMinutes: config.checkIntervalMinutes
          },
          storeStats: {
            total: STORE_REGISTRY.length,
            supported: supportedCount,
            unsupported: unsupportedCount
          },
          apiCredentialsConfigured: {
            kroger: Boolean(config.apis.krogerClientId && config.apis.krogerClientSecret),
            bestbuy: Boolean(config.apis.bestBuyApiKey),
            ebay: Boolean(config.apis.ebayClientId && config.apis.ebayClientSecret)
          },
          aiStatus: getAiStatus(config)
        });
      }

      if (pathname === '/api/assistant/suggest' && method === 'POST') {
        const body = await readJsonBody(req);
        const result = await suggestWatchFromNaturalLanguage(body.query, config);
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/assistant/audit-deal' && method === 'POST') {
        const body = await readJsonBody(req);
        const result = await auditDealWithAi(body, config);
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/stores' && method === 'GET') {
        return sendJson(res, 200, {
          stores: STORE_REGISTRY,
          technicalIssues: TECHNICAL_FEASIBILITY_ISSUES
        });
      }

      if (pathname === '/api/stores/lookup' && method === 'GET') {
        const rawUrl = urlObj.searchParams.get('url') || '';
        const matched = matchStoreByUrl(rawUrl);
        return sendJson(res, 200, { matched });
      }

      if (pathname === '/api/items' && method === 'POST') {
        const body = await readJsonBody(req);
        const adapter = body.adapter || 'auto';

        let matchedStore = null;
        if (body.storeId) matchedStore = getStoreById(body.storeId);
        if (!matchedStore && body.url) matchedStore = matchStoreByUrl(body.url);
        if (!matchedStore && adapter === 'kroger_api') matchedStore = getStoreById('kroger');
        if (!matchedStore && adapter === 'bestbuy_api') matchedStore = getStoreById('bestbuy');
        if (!matchedStore && adapter === 'ebay_api') matchedStore = getStoreById('ebay');
        if (!matchedStore && adapter === 'cheapshark_api') matchedStore = getStoreById('cheapshark');
        if (!matchedStore && adapter === 'deal_feed_rss') matchedStore = getStoreById('deal_feed_rss');

        const created = store.addItem({
          name: body.name || body.keyword || 'Watched Item',
          adapter,
          storeId: matchedStore?.id || 'generic_schema',
          storeName: body.storeName || matchedStore?.name || 'Online Retailer',
          url: body.url || '',
          skuOrUpc: body.skuOrUpc || '',
          keyword: body.keyword || '',
          zipCode: body.zipCode || store.getSettings().defaultZipCode || config.defaultZipCode,
          targetPrice: body.targetPrice,
          minDropPercent: body.minDropPercent ?? 10,
          notifyOnSale: body.notifyOnSale !== false,
          notifyOnClearance: body.notifyOnClearance !== false,
          alertEmail: body.alertEmail || '',
          demoState:
            adapter === 'demo'
              ? {
                  regularPrice: Number(body.regularPrice || 100),
                  currentPrice: Number(body.regularPrice || 100),
                  isOnSale: false,
                  isClearance: false,
                  localStoreLabel: `Demo Local Store (ZIP ${body.zipCode || '10001'})`
                }
              : null
        });

        let checkOutcome = null;
        if (body.checkImmediately !== false) {
          checkOutcome = await monitor.checkOne(created.id);
        }
        return sendJson(res, 201, {
          item: checkOutcome?.item || created,
          checkOutcome
        });
      }

      const itemDeleteMatch = pathname.match(/^\/api\/items\/([^/]+)$/);
      if (itemDeleteMatch && method === 'DELETE') {
        const deleted = store.deleteItem(itemDeleteMatch[1]);
        return sendJson(res, deleted ? 200 : 404, { deleted });
      }

      const itemCheckMatch = pathname.match(/^\/api\/items\/([^/]+)\/check$/);
      if (itemCheckMatch && method === 'POST') {
        const outcome = await monitor.checkOne(itemCheckMatch[1]);
        return sendJson(res, 200, outcome);
      }

      const itemSimMatch = pathname.match(/^\/api\/items\/([^/]+)\/simulate$/);
      if (itemSimMatch && method === 'POST') {
        const body = await readJsonBody(req);
        const outcome = await monitor.simulateDemoDrop(itemSimMatch[1], body);
        return sendJson(res, 200, outcome);
      }

      if (pathname === '/api/check-all' && method === 'POST') {
        const outcomes = await monitor.checkAll();
        return sendJson(res, 200, { checked: outcomes.length, outcomes });
      }

      if (pathname === '/api/settings' && method === 'PUT') {
        const body = await readJsonBody(req);
        const updated = store.updateSettings({
          alertToEmail: body.alertToEmail ?? store.getSettings().alertToEmail,
          defaultZipCode: body.defaultZipCode ?? store.getSettings().defaultZipCode,
          alertCooldownHours:
            body.alertCooldownHours !== undefined
              ? Number(body.alertCooldownHours)
              : store.getSettings().alertCooldownHours
        });
        return sendJson(res, 200, { settings: updated });
      }

      if (pathname === '/api/email/test' && method === 'POST') {
        const body = await readJsonBody(req);
        const settings = store.getSettings();
        const to = body.to || settings.alertToEmail || config.email.to;
        const emailPayload = renderAlertEmail({
          item: {
            id: 'test',
            name: 'Sample Clearance Alert — Espresso Machine',
            storeName: 'Demo Specialty Retailer',
            url: 'https://example.com/products/espresso-machine'
          },
          result: {
            title: 'Sample Clearance Alert — Espresso Machine',
            currentPrice: 119.99,
            regularPrice: 249.99,
            currency: 'USD',
            isOnSale: true,
            isClearance: true,
            localStoreLabel: `Local Store (ZIP ${settings.defaultZipCode || config.defaultZipCode})`,
            saleEvidence: 'Test email triggered manually from Price Drop Radar dashboard.'
          },
          evaluation: {
            primaryType: 'clearance',
            reasons: [
              'Item marked as CLEARANCE / closeout',
              'On sale: 52.0% off regular price ($249.99 -> $119.99)'
            ],
            savingsDollars: 130,
            savingsPercent: 52
          },
          to
        });
        const record = await emailService.sendEmail(emailPayload);
        return sendJson(res, 200, { record });
      }

      const outboxHtmlMatch = pathname.match(/^\/api\/outbox\/([^/]+)\/html$/);
      if (outboxHtmlMatch && method === 'GET') {
        const html = emailService.getOutboxHtml(decodeURIComponent(outboxHtmlMatch[1]));
        if (!html) {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          return res.end('Email preview not found');
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(html);
      }

      // --- Static Files ---
      const safeRel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const fullPath = path.resolve(PUBLIC_DIR, safeRel);
      if (!fullPath.startsWith(PUBLIC_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        return res.end('Not found');
      }

      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
    } catch (err) {
      sendJson(res, 500, { error: err.message || 'Internal Server Error' });
    }
  });

  return { server, store, emailService, monitor };
}

// Start server when run directly
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
if (isMain) {
  const config = getConfig();
  const { server, monitor } = createAppServer({ config });
  server.listen(config.port, () => {
    console.log(`Price Drop Radar running at http://localhost:${config.port}`);
    console.log(`Email mode: ${config.email.mode} (recipient: ${config.email.to})`);
    console.log(`Auto-check interval: every ${config.checkIntervalMinutes} minutes`);
  });

  if (config.checkIntervalMinutes > 0) {
    setInterval(async () => {
      try {
        const outcomes = await monitor.checkAll();
        const alertsSent = outcomes.filter((o) => o.emailRecord).length;
        console.log(`[Scheduler] Checked ${outcomes.length} items; alerts triggered: ${alertsSent}`);
      } catch (err) {
        console.error('[Scheduler] Error during scheduled check:', err.message);
      }
    }, config.checkIntervalMinutes * 60 * 1000).unref();
  }
}
