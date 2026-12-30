export const DEFAULT_USER_AGENT =
  'PriceDropRadar/1.0 (+personal-price-monitor; respects robots and bot blocks)';

export function parseMoney(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.round(value * 100) / 100;
  }
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/,/g, '').match(/(\d+(?:\.\d{1,2})?)/);
  if (!cleaned) return null;
  const num = Number(cleaned[1]);
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) / 100 : null;
}

const CLEARANCE_REGEX = /\b(clearance|closeout|final\s+sale|liquidation|markdown|manager'?s?\s+special|last\s+chance|discontinued)\b/i;
const SALE_REGEX = /\b(on\s+sale|rollback|flash\s+deal|limited\s+time\s+deal|promo\s+price|instant\s+savings|save\s+\d+%|\d+%\s+off|weekly\s+ad)\b/i;

export function detectClearanceText(text = '') {
  return CLEARANCE_REGEX.test(String(text));
}

export function detectSaleText(text = '') {
  return SALE_REGEX.test(String(text));
}

/**
 * Detect common anti-bot / WAF / CAPTCHA interstitials honestly.
 * We NEVER attempt to bypass CAPTCHAs or access controls — we report them clearly.
 */
export function detectBotBlock(statusCode, html = '', headers = {}) {
  const lower = String(html || '').toLowerCase();
  const server = String(headers['server'] || '').toLowerCase();

  if (statusCode === 403 || statusCode === 429 || statusCode === 503) {
    if (lower.includes('perimeterx') || lower.includes('px-captcha') || lower.includes('press & hold')) {
      return { blocked: true, barrier: 'HUMAN / PerimeterX bot challenge', httpStatus: statusCode };
    }
    if (lower.includes('cloudflare') || lower.includes('cf-turnstile') || lower.includes('just a moment') || server.includes('cloudflare')) {
      return { blocked: true, barrier: 'Cloudflare bot / Turnstile protection', httpStatus: statusCode };
    }
    if (lower.includes('akamai') || lower.includes('access denied') || lower.includes('reference #')) {
      return { blocked: true, barrier: 'Akamai WAF Access Denied', httpStatus: statusCode };
    }
    if (lower.includes('datadome')) {
      return { blocked: true, barrier: 'DataDome bot protection', httpStatus: statusCode };
    }
    return { blocked: true, barrier: `HTTP ${statusCode} automated access blocked`, httpStatus: statusCode };
  }

  if (
    lower.includes('enter the characters you see below') ||
    lower.includes('robot or human') ||
    lower.includes('verify you are human') ||
    lower.includes('g-recaptcha') ||
    lower.includes('h-captcha') ||
    lower.includes('cf-turnstile')
  ) {
    return { blocked: true, barrier: 'CAPTCHA / human verification challenge', httpStatus: statusCode };
  }

  return { blocked: false, barrier: null, httpStatus: statusCode };
}

export async function fetchWithTimeout(url, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': DEFAULT_USER_AGENT,
        'Accept-Language': 'en-US,en;q=0.9',
        ...(options.headers || {})
      }
    });
    const text = await res.text();
    const headersObj = {};
    res.headers.forEach((v, k) => {
      headersObj[k.toLowerCase()] = v;
    });
    return { ok: res.ok, status: res.status, text, headers: headersObj, finalUrl: res.url };
  } finally {
    clearTimeout(timer);
  }
}
