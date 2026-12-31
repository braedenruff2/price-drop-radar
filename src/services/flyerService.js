import { detectBotBlock } from '../adapters/utils.js';
import { launchBrowser } from './browser.js';

const SEARCH_RESPONSE = /\/items\/search\?/;

/** Search terms for one watchlist item: its `a|b|c` keywords, else its name. */
export function searchTermsFor(item) {
  const terms = String(item.keyword || '')
    .split('|')
    .map((t) => t.trim())
    .filter(Boolean);
  return terms.length > 0 ? terms : [item.name].filter(Boolean);
}

/** Flipp's search is fuzzy, so keep only results that contain every word of the term. */
export function matchesTerm(term, text) {
  const clean = (s) => String(s || '').toLowerCase().replace(/president['’]s choice/g, 'pc').replace(/[®™*]/g, '');
  const hay = clean(text);
  return clean(term)
    .split(/[^a-z0-9.]+/)
    .filter(Boolean)
    .every((w) => new RegExp(`(^|[^a-z0-9])${w.replace(/s$/, '').replace(/\./g, '\\.')}(e?s)?([^a-z0-9]|$)`).test(hay));
}

/** Flyer dates are midnight-to-midnight Eastern, whatever the shopper's own time zone is. */
export function flyerDate(iso) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(d);
}

const numberOrNull = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export function normalizeFlyerItem(raw, now = new Date()) {
  const price = numberOrNull(raw.current_price);
  const before = String(raw.pre_price_text || '').trim();
  const after = String(raw.post_price_text || '').trim();
  const multi = before.match(/^(\d+)\s*\/$/);
  return {
    store: raw.merchant_name || raw.merchant || 'Unknown store',
    name: String(raw.name || '').trim(),
    price,
    // "2/ $12" means two for $12.
    priceEach: price !== null && multi ? Math.round((price / Number(multi[1])) * 100) / 100 : price,
    priceText: price === null ? null : [before, `$${price.toFixed(2)}`, after].filter(Boolean).join(' '),
    perLb: /^\/?\s*lb\b/i.test(after),
    regularPrice: numberOrNull(raw.original_price),
    saleStory: raw.sale_story || null,
    validFrom: flyerDate(raw.valid_from),
    validTo: flyerDate(raw.valid_to),
    startsLater: Boolean(raw.valid_from && new Date(raw.valid_from) > now)
  };
}

export function parseFlippSearch(body, term, now = new Date()) {
  const data = JSON.parse(body);
  const seen = new Set();
  const tidy = (list) =>
    (Array.isArray(list) ? list : [])
      .filter((r) => matchesTerm(term, `${r.merchant_name || r.merchant || ''} ${r.name}`))
      .filter((r) => !r.valid_to || new Date(r.valid_to) >= now)
      .map((r) => normalizeFlyerItem(r, now))
      .filter((i) => {
        const key = [i.store, i.name, i.priceText, i.validFrom].join('|');
        return seen.has(key) ? false : seen.add(key);
      });
  return { flyer: tidy(data.items), online: tidy(data.ecom_items) };
}

/** Only a per-lb target against a per-lb price is a like-for-like comparison. */
export function meetsTarget(item, deal) {
  if (!/\/\s*lb\b/i.test(item.name || '') || !item.targetPrice || !deal.perLb || deal.priceEach === null) return null;
  return deal.priceEach <= item.targetPrice;
}

/** One search at a time in one tab: Flipp stopped answering when several tabs searched at once. */
export async function checkFlyers({ items, postalCode, now = new Date(), launch = launchBrowser, retryDelayMs = 8000 }) {
  const postal = String(postalCode || '').replace(/\s/g, '');
  const jobs = items.flatMap((item) => searchTermsFor(item).map((term) => ({ item, term })));
  const results = new Map(items.map((i) => [i.id, { id: i.id, name: i.name, targetPrice: i.targetPrice ?? null, flyer: [], online: [], problems: [] }]));
  if (jobs.length === 0) return { checkedAt: now.toISOString(), source: 'flipp.com', items: [] };

  const browser = await launch();
  try {
    const page = await browser.newPage();
    const search = async (term) => {
      const url = `https://flipp.com/en-ca/search/${encodeURIComponent(term)}?postal_code=${postal}`;
      const res = await page.open(url, { captureUrl: SEARCH_RESPONSE });
      const hit = res.captured.find((c) => c.status === 200);
      if (hit) return parseFlippSearch(hit.body, term, now);
      const block = detectBotBlock(res.status, res.html);
      const err = new Error(
        block.blocked
          ? `blocked: ${block.barrier}`
          : `no search results loaded (page HTTP ${res.status}, search HTTP ${res.captured.map((c) => c.status).join(', ') || 'none'})`
      );
      err.blocked = block.blocked;
      throw err;
    };
    for (const { item, term } of jobs) {
      const out = results.get(item.id);
      try {
        const parsed = await search(term).catch(async (err) => {
          if (err.blocked) throw err; // never push against a refusal
          await new Promise((r) => setTimeout(r, retryDelayMs));
          return search(term);
        });
        for (const kind of ['flyer', 'online']) {
          for (const deal of parsed[kind]) {
            const dup = out[kind].some((d) => d.store === deal.store && d.name === deal.name && d.priceText === deal.priceText && d.validFrom === deal.validFrom);
            if (!dup) out[kind].push({ ...deal, meetsTarget: meetsTarget(item, deal) });
          }
        }
      } catch (err) {
        out.problems.push(`"${term}": ${err.message}`);
      }
    }
  } finally {
    await browser.close();
  }

  const byPrice = (a, b) => (a.priceEach ?? Infinity) - (b.priceEach ?? Infinity);
  for (const r of results.values()) {
    r.flyer.sort((a, b) => Number(b.perLb) - Number(a.perLb) || byPrice(a, b));
    r.online.sort(byPrice);
  }
  return { checkedAt: now.toISOString(), source: 'flipp.com', items: [...results.values()] };
}

export function formatFlyers(report, { onlineLimit = 8 } = {}) {
  const line = (d) =>
    `  - ${d.store}: ${d.name} | ${d.priceText || 'no price shown'}` +
    (d.regularPrice ? ` (store says reg. $${d.regularPrice.toFixed(2)})` : '') +
    (d.validTo ? ` | ${d.validFrom} to ${d.validTo}${d.startsLater ? ' (NOT STARTED YET)' : ''}` : '') +
    (d.saleStory ? ` | ${d.saleStory}` : '') +
    (d.meetsTarget ? ' | MEETS TARGET' : '');
  return report.items
    .map((i) => [
      `\n## ${i.name}${i.targetPrice ? ` (target $${i.targetPrice.toFixed(2)})` : ''}`,
      ...(i.flyer.length ? i.flyer.map(line) : ['  No matching local flyer items.']),
      ...(i.online.length ? [`  Online listings (cheapest ${Math.min(onlineLimit, i.online.length)} of ${i.online.length}):`, ...i.online.slice(0, onlineLimit).map(line)] : []),
      ...i.problems.map((p) => `  PROBLEM ${p}`)
    ].join('\n'))
    .join('\n');
}
