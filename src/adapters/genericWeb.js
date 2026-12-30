import * as cheerio from 'cheerio';
import {
  detectBotBlock,
  detectClearanceText,
  detectSaleText,
  fetchWithTimeout,
  parseMoney
} from './utils.js';

function collectJsonLdNodes(data, acc = []) {
  if (!data || typeof data !== 'object') return acc;
  if (Array.isArray(data)) {
    for (const item of data) collectJsonLdNodes(item, acc);
    return acc;
  }
  acc.push(data);
  if (Array.isArray(data['@graph'])) {
    collectJsonLdNodes(data['@graph'], acc);
  }
  return acc;
}

function extractOfferFromProduct(product) {
  const offers = product?.offers;
  if (!offers) return null;
  const offerList = Array.isArray(offers) ? offers : [offers];

  for (const offer of offerList) {
    if (!offer || typeof offer !== 'object') continue;
    const price = parseMoney(offer.price ?? offer.lowPrice);
    if (price !== null) {
      let regularPrice = null;
      if (offer.highPrice && parseMoney(offer.highPrice) > price) {
        regularPrice = parseMoney(offer.highPrice);
      }
      if (Array.isArray(offer.priceSpecification)) {
        for (const spec of offer.priceSpecification) {
          const type = String(spec?.priceType || '').toLowerCase();
          const val = parseMoney(spec?.price);
          if (val !== null && (type.includes('listprice') || type.includes('strikethrough') || val > price)) {
            regularPrice = Math.max(regularPrice || 0, val);
          }
        }
      }
      const availability = String(offer.availability || '').toLowerCase();
      const inStock = availability ? !availability.includes('outofstock') : null;
      return {
        currentPrice: price,
        regularPrice,
        currency: offer.priceCurrency || 'USD',
        inStock
      };
    }
  }
  return null;
}

/**
 * Pure HTML parser (easy to unit-test with offline fixtures!).
 */
export function parseProductHtml(html, pageUrl = '') {
  const $ = cheerio.load(html || '');
  let title =
    $('meta[property="og:title"]').attr('content') ||
    $('h1').first().text().trim() ||
    $('title').text().trim() ||
    'Watched Product';

  let currentPrice = null;
  let regularPrice = null;
  let currency = 'USD';
  let inStock = null;
  let extractionMethod = null;

  // 1. Schema.org JSON-LD (most reliable standard across online stores)
  $('script[type="application/ld+json"]').each((_, el) => {
    if (currentPrice !== null) return;
    const raw = $(el).contents().text().trim();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      const nodes = collectJsonLdNodes(parsed);
      for (const node of nodes) {
        const type = Array.isArray(node['@type'])
          ? node['@type'].join(' ').toLowerCase()
          : String(node['@type'] || '').toLowerCase();
        if (type.includes('product')) {
          const offer = extractOfferFromProduct(node);
          if (offer) {
            currentPrice = offer.currentPrice;
            regularPrice = offer.regularPrice;
            currency = offer.currency || 'USD';
            inStock = offer.inStock;
            if (node.name) title = String(node.name).trim();
            extractionMethod = 'schema_json_ld';
            break;
          }
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  });

  // 2. OpenGraph / Product Meta Tags
  if (currentPrice === null) {
    const metaPrice =
      $('meta[property="product:price:amount"]').attr('content') ||
      $('meta[property="og:price:amount"]').attr('content') ||
      $('meta[name="twitter:data1"]').attr('content') ||
      $('[itemprop="price"]').attr('content') ||
      $('[itemprop="price"]').first().text();

    const parsedMeta = parseMoney(metaPrice);
    if (parsedMeta !== null) {
      currentPrice = parsedMeta;
      currency =
        $('meta[property="product:price:currency"]').attr('content') ||
        $('meta[property="og:price:currency"]').attr('content') ||
        'USD';
      extractionMethod = 'meta_tags';
    }
  }

  // 3. Common e-commerce / WooCommerce DOM selectors
  if (currentPrice === null) {
    const priceSelectors = [
      '.price ins .woocommerce-Price-amount',
      '.product-price .sale-price',
      '[data-testid="price"]',
      '.price--sale',
      '.current-price',
      '.price'
    ];
    for (const sel of priceSelectors) {
      const txt = $(sel).first().text().trim();
      const val = parseMoney(txt);
      if (val !== null) {
        currentPrice = val;
        extractionMethod = `css:${sel}`;
        break;
      }
    }
  }

  // Look for strikethrough / regular / compare-at price in DOM if not yet found
  if (currentPrice !== null && (regularPrice === null || regularPrice <= currentPrice)) {
    const regSelectors = [
      '.price del .woocommerce-Price-amount',
      'del .price',
      'del',
      's',
      '.compare-at-price',
      '.regular-price',
      '.was-price',
      '.list-price',
      '[data-testid="was-price"]'
    ];
    for (const sel of regSelectors) {
      const txt = $(sel).first().text().trim();
      const val = parseMoney(txt);
      if (val !== null && val > currentPrice) {
        regularPrice = val;
        break;
      }
    }
  }

  if (currentPrice === null) {
    return {
      status: 'parse_failed',
      title,
      message:
        'Could not locate a structured price in static HTML. The site likely renders prices dynamically via JavaScript/API or requires a store location session.'
    };
  }

  if (regularPrice === null || regularPrice < currentPrice) {
    regularPrice = currentPrice;
  }

  // Examine product header, badges, and URL for sale/clearance signals
  const badgeText = [
    pageUrl,
    title,
    $('.badge, .sale-badge, .clearance-badge, .tag, .promo, .savings, .onsale, [class*="clearance"], [class*="sale"]').text()
  ].join(' ');

  const isPriceDiscounted = regularPrice > currentPrice;
  const discountPct =
    isPriceDiscounted && regularPrice > 0
      ? Math.round(((regularPrice - currentPrice) / regularPrice) * 100)
      : 0;

  const isClearance = detectClearanceText(badgeText);
  const isOnSale = isPriceDiscounted || isClearance || detectSaleText(badgeText);

  const evidenceParts = [];
  if (isClearance) evidenceParts.push('Clearance badge/keyword detected');
  if (isPriceDiscounted) {
    evidenceParts.push(`Regular $${regularPrice.toFixed(2)} -> Now $${currentPrice.toFixed(2)} (${discountPct}% off)`);
  } else if (isOnSale) {
    evidenceParts.push('Sale/promo label detected on page');
  } else {
    evidenceParts.push('Standard price detected');
  }

  return {
    status: 'ok',
    source: extractionMethod,
    title: title.slice(0, 180),
    currentPrice,
    regularPrice,
    currency,
    isOnSale,
    isClearance,
    inStock,
    saleEvidence: evidenceParts.join('; ')
  };
}

export async function checkGenericWebUrl(rawUrl, fetcher = fetchWithTimeout) {
  const res = await fetcher(rawUrl, {
    headers: {
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
    }
  });

  const block = detectBotBlock(res.status, res.text, res.headers);
  if (block.blocked) {
    return {
      status: 'blocked',
      barrier: block.barrier,
      message: `Unable to read price: blocked by ${block.barrier} (HTTP ${block.httpStatus}). Automated scraping is restricted by this retailer.`
    };
  }

  if (!res.ok) {
    return {
      status: 'error',
      message: `HTTP ${res.status} returned when fetching product page.`
    };
  }

  return parseProductHtml(res.text, rawUrl);
}
