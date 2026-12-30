import * as cheerio from 'cheerio';
import { detectClearanceText, fetchWithTimeout, parseMoney } from './utils.js';

export const DEFAULT_DEAL_FEED_URL = 'https://forums.redflagdeals.com/feed/forum/9';
export const SLICKDEALS_FEED_URL = 'https://slickdeals.net/newsearch.php?mode=frontpage&searcharea=deals&searchin=first&rss=1';

/**
 * Pure RSS/Atom XML parser for deal alerts.
 * Supports OR-groups separated by "|" (e.g., "screenbeam|moca") and space-separated AND terms.
 */
export function parseDealFeedXml(xml, keyword) {
  const $ = cheerio.load(xml || '', { xmlMode: true });
  const groups = String(keyword || '')
    .toLowerCase()
    .split('|')
    .map((g) => g.trim().split(/\s+/).filter(Boolean))
    .filter((g) => g.length > 0);

  const matches = [];
  $('item, entry').each((_, el) => {
    const title = $(el).find('title').first().text().trim();
    const link =
      $(el).find('link').first().text().trim() ||
      $(el).find('link').first().attr('href') ||
      '';
    const description = $(el).find('description, summary, content').first().text().trim();
    const pubDate = $(el).find('pubDate, updated, published').first().text().trim();

    const haystack = `${title} ${description}`.toLowerCase();
    const matched =
      groups.length === 0 ||
      groups.some((terms) => terms.every((t) => haystack.includes(t)));
    if (!matched) return;

    const priceMatch = title.match(/\$\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)/);
    const price = priceMatch ? parseMoney(priceMatch[1]) : null;
    const isClearance = detectClearanceText(`${title} ${description}`) || /\bymmv\b/i.test(title);

    matches.push({ title, link, price, isClearance, pubDate });
  });

  return matches;
}

export async function checkDealFeedRss(item, fetcher = fetchWithTimeout) {
  const feedUrl = item.url || DEFAULT_DEAL_FEED_URL;
  const keyword = item.keyword || item.name;
  const res = await fetcher(feedUrl, {
    headers: { Accept: 'application/rss+xml, application/xml, text/xml' }
  });

  if (!res.ok) {
    return {
      status: 'error',
      message: `RSS feed returned HTTP ${res.status}.`
    };
  }

  const matches = parseDealFeedXml(res.text, keyword);
  if (matches.length === 0) {
    return {
      status: 'no_match',
      title: item.name,
      currentPrice: item.currentPrice,
      regularPrice: item.regularPrice,
      isOnSale: false,
      isClearance: false,
      saleEvidence: `No current deals matching "${keyword}" in feed.`
    };
  }

  const best = matches.find((m) => m.price !== null) || matches[0];
  return {
    status: 'ok',
    source: 'deal_feed_rss',
    title: best.title,
    currentPrice: best.price,
    regularPrice: item.regularPrice || best.price,
    currency: 'USD',
    isOnSale: true,
    isClearance: best.isClearance,
    inStock: true,
    resolvedUrl: best.link || feedUrl,
    saleEvidence: `Matched community deal feed post: "${best.title}" (${matches.length} match${matches.length === 1 ? '' : 'es'})`
  };
}
