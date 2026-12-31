import fs from 'node:fs';
import path from 'node:path';
import { getConfig } from './config.js';
import { StateStore } from './storage/store.js';
import { EmailService, renderAlertEmail, renderDigestEmail } from './services/emailService.js';
import { MonitorService } from './services/monitorService.js';
import { launchBrowser } from './services/browser.js';
import { checkFlyers, formatFlyers } from './services/flyerService.js';
import { detectBotBlock } from './adapters/utils.js';
import {
  getSupportedStores,
  getUnsupportedStores,
  matchStoreByUrl,
  TECHNICAL_FEASIBILITY_ISSUES
} from './registry/stores.js';
import { seedInitialDataIfEmpty } from './seed.js';

const config = getConfig();
const store = new StateStore(config.stateFile);
seedInitialDataIfEmpty(store);
const emailService = new EmailService(config);
const monitor = new MonitorService({ store, emailService, config });

const [, , cmd = 'help', ...args] = process.argv;

async function main() {
  switch (cmd) {
    case 'stores': {
      console.log('\n=== SUPPORTED / API-CAPABLE STORES ===');
      for (const s of getSupportedStores()) {
        console.log(`- ${s.name}`);
        console.log(`  Online: ${s.onlineSupport} | Local Sale: ${s.localInStoreSaleSupport} | Clearance: ${s.clearanceDetection}`);
        console.log(`  Note: ${s.summary}`);
      }
      console.log('\n=== STORES WHERE SALES/CLEARANCE CANNOT BE RELIABLY DETERMINED ===');
      for (const s of getUnsupportedStores()) {
        console.log(`- ${s.name} [${s.category}]`);
        console.log(`  Why not: ${s.summary}`);
        for (const issue of s.technicalIssues) {
          console.log(`    * ${issue}`);
        }
        console.log(`  Alternative: ${s.recommendedAlternative}`);
      }
      console.log('\n=== CORE TECHNICAL FEASIBILITY CONSTRAINTS ===');
      for (const t of TECHNICAL_FEASIBILITY_ISSUES) {
        console.log(`- [${t.severity.toUpperCase()}] ${t.title}: ${t.explanation}`);
      }
      break;
    }

    case 'list': {
      const items = store.listItems();
      if (items.length === 0) {
        console.log('Watchlist is empty.');
        return;
      }
      for (const i of items) {
        const price = i.currentPrice !== null ? `$${i.currentPrice.toFixed(2)}` : 'n/a';
        const target = i.targetPrice !== null ? `$${i.targetPrice.toFixed(2)}` : 'any drop';
        console.log(`[${i.id}] ${i.name} | ${i.storeName} | Now: ${price} | Target: ${target} | Status: ${i.lastStatus}`);
      }
      break;
    }

    case 'check': {
      const targetId = args[0];
      const outcomes = targetId ? [await monitor.checkOne(targetId)] : await monitor.checkAll();
      for (const o of outcomes) {
        const price = o.item.currentPrice !== null ? `$${o.item.currentPrice.toFixed(2)}` : 'n/a';
        const alertNote = o.emailRecord
          ? ` >>> ALERT SENT (${o.emailRecord.delivery}) -> ${o.emailRecord.to}`
          : o.evaluation?.suppressedByCooldown
            ? ' (alert suppressed by cooldown)'
            : '';
        console.log(`[${o.item.lastStatus}] ${o.item.name} -> ${price} | ${o.item.lastStatusMessage}${alertNote}`);
      }
      break;
    }

    case 'add': {
      const [urlOrKeyword, targetPriceStr, ...nameParts] = args;
      if (!urlOrKeyword) {
        console.log('Usage: node src/cli.js add <url> [targetPrice] [name...]');
        process.exit(1);
      }
      const matched = matchStoreByUrl(urlOrKeyword);
      const item = store.addItem({
        name: nameParts.join(' ') || urlOrKeyword,
        url: urlOrKeyword,
        storeId: matched?.id || 'generic_schema',
        storeName: matched?.name || 'Online Store',
        targetPrice: targetPriceStr ? Number(targetPriceStr) : null
      });
      console.log(`Added [${item.id}] ${item.name} (Matched store: ${item.storeName})`);
      if (matched && !matched.canDetermineSale) {
        console.log(`WARNING: ${matched.name} cannot be reliably tracked automatically: ${matched.summary}`);
      }
      break;
    }

    case 'test-email': {
      const to = args[0] || store.getSettings().alertToEmail || config.email.to;
      const payload = renderAlertEmail({
        item: {
          id: 'cli-test',
          name: 'CLI Test Clearance Item',
          storeName: 'Demo Store',
          url: 'https://example.com/item'
        },
        result: {
          title: 'CLI Test Clearance Item',
          currentPrice: 29.99,
          regularPrice: 79.99,
          currency: 'USD',
          isOnSale: true,
          isClearance: true,
          saleEvidence: 'Triggered via CLI test-email command.'
        },
        evaluation: {
          primaryType: 'clearance',
          reasons: ['Item marked as CLEARANCE / closeout', 'On sale: 62.5% off regular price'],
          savingsDollars: 50,
          savingsPercent: 62.5
        },
        to
      });
      const rec = await emailService.sendEmail(payload);
      console.log(`Email processed (${rec.delivery}) for ${rec.to}`);
      console.log(`Preview HTML saved to: ${config.outboxDir}\\${rec.htmlFile}`);
      break;
    }

    case 'send-digest': {
      const [reportPath, ...subjectParts] = args;
      if (!reportPath || !fs.existsSync(reportPath)) {
        console.error('Usage: node src/cli.js send-digest <path-to-markdown-report> [subject...]');
        process.exit(1);
      }
      const markdownBody = fs.readFileSync(reportPath, 'utf8');
      const today = new Date().toISOString().slice(0, 10);
      const subject = subjectParts.join(' ') || `Price Drop Radar Daily Digest (${today})`;
      const to = store.getSettings().alertToEmail || config.email.to;
      const payload = renderDigestEmail({ subject, markdownBody, to });
      const rec = await emailService.sendEmail({
        ...payload,
        metadata: { type: 'daily_digest', reportPath }
      });
      console.log(`Digest email processed (${rec.delivery}) for ${rec.to}`);
      console.log(`Preview HTML saved to: ${config.outboxDir}\\${rec.htmlFile}`);
      break;
    }

    case 'flyers': {
      const items = args[0] ? [store.getItem(args[0])].filter(Boolean) : store.listItems();
      if (args[0] && items.length === 0) throw new Error(`Item ${args[0]} not found`);
      const report = await checkFlyers({ items, postalCode: config.defaultZipCode });
      const file = path.join(config.dataDir, 'flyers-latest.json');
      fs.writeFileSync(file, JSON.stringify(report, null, 2), 'utf8');
      console.log(`Live local flyers from ${report.source}, checked ${report.checkedAt}`);
      console.log(formatFlyers(report));
      const problems = report.items.reduce((n, i) => n + i.problems.length, 0);
      console.log(`\n${problems} search problem(s). Full results: ${file}`);
      if (problems > 0) process.exitCode = 2;
      break;
    }

    case 'browse': {
      if (!/^https?:\/\//i.test(args[0] || '')) {
        console.error('Usage: node src/cli.js browse <http(s) url>');
        process.exit(1);
      }
      const browser = await launchBrowser();
      try {
        const page = await browser.newPage();
        const res = await page.open(args[0]);
        const block = detectBotBlock(res.status, res.html);
        console.log(`HTTP ${res.status} | ${res.title} | ${res.url}`);
        if (block.blocked) {
          console.log(`BLOCKED: ${block.barrier}. Not bypassed; open the link yourself to check it.`);
          process.exitCode = 2;
        } else {
          console.log(res.text.slice(0, 20000));
        }
      } finally {
        await browser.close();
      }
      break;
    }

    default: {
      console.log(`Price Drop Radar CLI
Commands:
  node src/cli.js stores                         List supported vs unsupported stores & technical limits
  node src/cli.js list                           List watched items
  node src/cli.js check [itemId]                 Run price check & send alerts for drops/sales/clearance
  node src/cli.js flyers [itemId]                Check live local flyers (Flipp) in a background browser
  node src/cli.js browse <url>                   Read one web page in a background browser
  node src/cli.js add <url> [targetPrice] [name] Add a product URL to the watchlist
  node src/cli.js send-digest <file> [subject]   Send a formatted daily digest email from a Markdown report
  node src/cli.js test-email [email]             Send a test clearance alert email
`);
    }
  }
}

main().catch((err) => {
  console.error('CLI error:', err.message);
  process.exit(1);
});
