import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatPrice(val, currency = 'USD') {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return 'See listing';
  const symbol = currency === 'USD' ? '$' : `${currency} `;
  return `${symbol}${Number(val).toFixed(2)}`;
}

const BADGE_META = {
  clearance: { label: 'CLEARANCE ALERT', bg: '#dc2626' },
  target_hit: { label: 'TARGET PRICE HIT', bg: '#16a34a' },
  price_drop: { label: 'PRICE DROP', bg: '#2563eb' },
  on_sale: { label: 'ON SALE', bg: '#d97706' }
};

export function renderAlertEmail({ item, result, evaluation, to }) {
  const badge = BADGE_META[evaluation.primaryType] || BADGE_META.on_sale;
  const priceStr = formatPrice(result.currentPrice, result.currency);
  const regularStr =
    result.regularPrice && result.regularPrice > (result.currentPrice ?? 0)
      ? formatPrice(result.regularPrice, result.currency)
      : null;

  const subject = `[${badge.label}] ${item.name} — Now ${priceStr}${
    evaluation.savingsPercent > 0 ? ` (${evaluation.savingsPercent}% off)` : ''
  }`;

  const link = result.resolvedUrl || item.url || '';
  const reasonsHtml = evaluation.reasons
    .map((r) => `<li style="margin:4px 0;">${escapeHtml(r)}</li>`)
    .join('');

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#0f172a;font-family:Segoe UI,Arial,sans-serif;color:#e2e8f0;">
    <div style="max-width:600px;margin:0 auto;background:#1e293b;border:1px solid #334155;border-radius:12px;overflow:hidden;">
      <div style="background:${badge.bg};color:#ffffff;padding:16px 24px;font-weight:700;letter-spacing:0.06em;font-size:13px;">
        ${escapeHtml(badge.label)} &bull; PRICE DROP RADAR
      </div>
      <div style="padding:24px;">
        <h1 style="margin:0 0 8px 0;font-size:20px;color:#f8fafc;">${escapeHtml(result.title || item.name)}</h1>
        <p style="margin:0 0 20px 0;font-size:14px;color:#94a3b8;">
          Store: <strong style="color:#e2e8f0;">${escapeHtml(item.storeName)}</strong>
          ${result.localStoreLabel ? `<br/>Local Store: <strong style="color:#e2e8f0;">${escapeHtml(result.localStoreLabel)}</strong>` : ''}
        </p>

        <div style="background:#0f172a;border:1px solid #334155;border-radius:10px;padding:16px 20px;margin-bottom:20px;">
          <div style="font-size:32px;font-weight:800;color:#4ade80;line-height:1.1;">
            ${escapeHtml(priceStr)}
            ${regularStr ? `<span style="font-size:16px;color:#94a3b8;text-decoration:line-through;font-weight:400;margin-left:10px;">${escapeHtml(regularStr)}</span>` : ''}
          </div>
          ${
            evaluation.savingsDollars > 0
              ? `<div style="margin-top:6px;font-size:14px;color:#86efac;">You save $${evaluation.savingsDollars.toFixed(2)} (${evaluation.savingsPercent}% off)</div>`
              : ''
          }
        </div>

        <div style="margin-bottom:20px;">
          <div style="font-size:12px;text-transform:uppercase;letter-spacing:0.05em;color:#94a3b8;margin-bottom:6px;">Why you received this alert</div>
          <ul style="margin:0;padding-left:18px;font-size:14px;color:#e2e8f0;">
            ${reasonsHtml}
          </ul>
          ${
            result.saleEvidence
              ? `<p style="margin:10px 0 0 0;font-size:13px;color:#94a3b8;">Details: ${escapeHtml(result.saleEvidence)}</p>`
              : ''
          }
        </div>

        ${
          link
            ? `<a href="${escapeHtml(link)}" style="display:inline-block;background:#3b82f6;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:8px;font-size:14px;">View Item / Deal &rarr;</a>`
            : ''
        }
      </div>
      <div style="padding:14px 24px;background:#0f172a;border-top:1px solid #334155;font-size:12px;color:#64748b;">
        Sent by Price Drop Radar &bull; Local &amp; Online Deal Monitor
      </div>
    </div>
  </body>
</html>`;

  const text = [
    `${badge.label}: ${result.title || item.name}`,
    `Store: ${item.storeName}`,
    result.localStoreLabel ? `Local Store: ${result.localStoreLabel}` : null,
    `Current Price: ${priceStr}${regularStr ? ` (Regular: ${regularStr})` : ''}`,
    evaluation.savingsDollars > 0
      ? `Savings: $${evaluation.savingsDollars.toFixed(2)} (${evaluation.savingsPercent}% off)`
      : null,
    '',
    'Reasons:',
    ...evaluation.reasons.map((r) => `- ${r}`),
    result.saleEvidence ? `Details: ${result.saleEvidence}` : null,
    link ? `Link: ${link}` : null
  ]
    .filter((line) => line !== null)
    .join('\n');

  return { to, subject, html, text };
}

export function renderDigestEmail({ subject, markdownBody, to }) {
  const safeTitle = escapeHtml(subject || 'Daily Price & Flyer Digest');
  const lines = String(markdownBody || '').split(/\r?\n/);
  const htmlLines = lines
    .map((line) => {
      if (line.startsWith('### ')) return `<h3 style="color:#93c5fd;margin:16px 0 6px;">${escapeHtml(line.slice(4))}</h3>`;
      if (line.startsWith('## ')) return `<h2 style="color:#f8fafc;margin:18px 0 8px;border-bottom:1px solid #334155;padding-bottom:4px;">${escapeHtml(line.slice(3))}</h2>`;
      if (line.startsWith('# ')) return `<h1 style="color:#f8fafc;margin:0 0 12px;font-size:20px;">${escapeHtml(line.slice(2))}</h1>`;
      if (/^\s*[-*]\s+/.test(line)) return `<div style="margin:4px 0 4px 14px;">&bull; ${escapeHtml(line.replace(/^\s*[-*]\s+/, ''))}</div>`;
      if (!line.trim()) return '<div style="height:8px;"></div>';
      return `<p style="margin:6px 0;">${escapeHtml(line)}</p>`;
    })
    .join('\n');

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#0f172a;font-family:Segoe UI,Arial,sans-serif;color:#e2e8f0;">
    <div style="max-width:680px;margin:0 auto;background:#1e293b;border:1px solid #334155;border-radius:12px;overflow:hidden;">
      <div style="background:#2563eb;color:#ffffff;padding:16px 24px;font-weight:700;letter-spacing:0.05em;font-size:13px;">
        DAILY DIGEST &bull; PRICE DROP RADAR
      </div>
      <div style="padding:24px;font-size:14px;line-height:1.55;">
        ${htmlLines}
      </div>
      <div style="padding:14px 24px;background:#0f172a;border-top:1px solid #334155;font-size:12px;color:#64748b;">
        Generated by Price Drop Radar Daily Automation
      </div>
    </div>
  </body>
</html>`;

  return {
    to,
    subject: subject || safeTitle,
    html,
    text: String(markdownBody || '')
  };
}

export class EmailService {
  constructor(config, transportFactory = null) {
    this.config = config;
    this.transportFactory = transportFactory;
    fs.mkdirSync(this.config.outboxDir, { recursive: true });
  }

  isSmtpConfigured() {
    const e = this.config.email;
    return Boolean(e.mode === 'smtp' && e.smtpHost && e.smtpUser && e.smtpPass);
  }

  getStatus() {
    const e = this.config.email;
    return {
      mode: this.isSmtpConfigured() ? 'smtp' : 'outbox',
      configuredMode: e.mode,
      smtpReady: this.isSmtpConfigured(),
      smtpHost: e.smtpHost || null,
      defaultRecipient: e.to,
      outboxDir: this.config.outboxDir
    };
  }

  createTransporter() {
    if (this.transportFactory) {
      return this.transportFactory();
    }
    const e = this.config.email;
    return nodemailer.createTransport({
      host: e.smtpHost,
      port: e.smtpPort,
      secure: e.smtpSecure,
      auth: {
        user: e.smtpUser,
        pass: e.smtpPass
      }
    });
  }

  async sendEmail({ to, subject, html, text, metadata = {} }) {
    const recipient = to || this.config.email.to;
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const slug = subject
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);
    const baseName = `${timestamp}_${slug || 'alert'}`;
    const htmlFile = path.join(this.config.outboxDir, `${baseName}.html`);
    const metaFile = path.join(this.config.outboxDir, `${baseName}.json`);

    let delivery = 'outbox_preview';
    let smtpMessageId = null;
    let smtpError = null;

    if (this.isSmtpConfigured()) {
      try {
        const transporter = this.createTransporter();
        const info = await transporter.sendMail({
          from: this.config.email.from,
          to: recipient,
          subject,
          text,
          html
        });
        delivery = 'smtp_sent';
        smtpMessageId = info.messageId || 'sent';
      } catch (err) {
        delivery = 'smtp_failed_saved_to_outbox';
        smtpError = err.message;
      }
    }

    fs.mkdirSync(this.config.outboxDir, { recursive: true });
    fs.writeFileSync(htmlFile, html, 'utf8');
    const record = {
      id: baseName,
      sentAt: new Date().toISOString(),
      to: recipient,
      from: this.config.email.from,
      subject,
      delivery,
      smtpMessageId,
      smtpError,
      htmlFile: `${baseName}.html`,
      text,
      metadata
    };
    fs.writeFileSync(metaFile, JSON.stringify(record, null, 2), 'utf8');

    return record;
  }

  listOutbox(limit = 30) {
    if (!fs.existsSync(this.config.outboxDir)) return [];
    const files = fs
      .readdirSync(this.config.outboxDir)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .reverse()
      .slice(0, limit);

    return files
      .map((f) => {
        try {
          return JSON.parse(fs.readFileSync(path.join(this.config.outboxDir, f), 'utf8'));
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  }

  getOutboxHtml(id) {
    const safeId = path.basename(id).replace(/[^a-zA-Z0-9._-]/g, '');
    const file = path.join(this.config.outboxDir, safeId.endsWith('.html') ? safeId : `${safeId}.html`);
    if (!fs.existsSync(file)) return null;
    return fs.readFileSync(file, 'utf8');
  }
}
