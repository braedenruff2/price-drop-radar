import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PROJECT_ROOT = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(PROJECT_ROOT, '.env') });

export function getConfig() {
  return {
    port: Number(process.env.PORT || 3456),
    checkIntervalMinutes: Number(process.env.CHECK_INTERVAL_MINUTES || 60),
    defaultZipCode: process.env.DEFAULT_ZIP_CODE || 'B3H 4R2',
    defaultCurrency: process.env.DEFAULT_CURRENCY || 'CAD',
    dataDir: path.join(PROJECT_ROOT, 'data'),
    stateFile: path.join(PROJECT_ROOT, 'data', 'state.json'),
    outboxDir: path.join(PROJECT_ROOT, 'data', 'outbox'),
    email: {
      mode: (process.env.EMAIL_MODE || 'outbox').toLowerCase(),
      to: process.env.ALERT_TO_EMAIL || 'you@example.com',
      from: process.env.EMAIL_FROM || 'Price Drop Radar <alerts@example.com>',
      smtpHost: process.env.SMTP_HOST || '',
      smtpPort: Number(process.env.SMTP_PORT || 587),
      smtpSecure: String(process.env.SMTP_SECURE || 'false').toLowerCase() === 'true',
      smtpUser: process.env.SMTP_USER || '',
      smtpPass: process.env.SMTP_PASS || ''
    },
    apis: {
      krogerClientId: process.env.KROGER_CLIENT_ID || '',
      krogerClientSecret: process.env.KROGER_CLIENT_SECRET || '',
      bestBuyApiKey: process.env.BESTBUY_API_KEY || '',
      ebayClientId: process.env.EBAY_CLIENT_ID || '',
      ebayClientSecret: process.env.EBAY_CLIENT_SECRET || ''
    },
    ai: {
      geminiApiKey: process.env.GEMINI_API_KEY || '',
      geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
      anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
      claudeModel: process.env.CLAUDE_MODEL || 'claude-3-5-sonnet-latest'
    }
  };
}
