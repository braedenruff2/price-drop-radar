import { detectBotBlock, detectClearanceText, fetchWithTimeout, parseMoney } from './utils.js';

/**
 * Parse a Shopify product JSON payload (`/products/<handle>.json`)
 */
export function parseShopifyProductJson(payload, variantId = null) {
  const product = payload?.product;
  if (!product || !Array.isArray(product.variants) || product.variants.length === 0) {
    return null;
  }

  let variant = null;
  if (variantId) {
    variant = product.variants.find((v) => String(v.id) === String(variantId)) || null;
  }
  if (!variant) {
    // Pick the first available variant, or fall back to the cheapest variant
    variant =
      product.variants.find((v) => v.available !== false) ||
      product.variants[0];
  }

  const currentPrice = parseMoney(variant.price);
  const compareAt = parseMoney(variant.compare_at_price);
  const regularPrice = compareAt && compareAt > currentPrice ? compareAt : currentPrice;
  const tags = Array.isArray(product.tags)
    ? product.tags.join(', ')
    : String(product.tags || '');

  const isOnSale = Boolean(currentPrice !== null && regularPrice !== null && currentPrice < regularPrice);
  const discountPct =
    isOnSale && regularPrice > 0 ? Math.round(((regularPrice - currentPrice) / regularPrice) * 100) : 0;

  const isClearance =
    detectClearanceText(`${product.title || ''} ${tags} ${product.product_type || ''}`) ||
    discountPct >= 40;

  return {
    status: 'ok',
    title: product.title || 'Shopify Product',
    currentPrice,
    regularPrice,
    currency: 'USD',
    isOnSale,
    isClearance,
    inStock: variant.available !== false,
    saleEvidence: isClearance
      ? `Clearance tag/discount detected (${discountPct}% off compare-at price)`
      : isOnSale
        ? `Compare-at price $${regularPrice.toFixed(2)} vs current $${currentPrice.toFixed(2)} (${discountPct}% off)`
        : 'Regular price (no compare-at discount)',
    metadata: {
      vendor: product.vendor || null,
      variantTitle: variant.title || null,
      tags
    }
  };
}

export async function checkShopifyUrl(rawUrl, fetcher = fetchWithTimeout) {
  const parsed = new URL(rawUrl);
  const match = parsed.pathname.match(/\/products\/([^/?#]+)/i);
  if (!match) {
    return null;
  }

  const handle = match[1].replace(/\.json$/i, '');
  const variantId = parsed.searchParams.get('variant');
  const jsonUrl = `${parsed.origin}/products/${handle}.json`;

  const res = await fetcher(jsonUrl, {
    headers: { Accept: 'application/json' }
  });

  const block = detectBotBlock(res.status, res.text, res.headers);
  if (block.blocked) {
    return {
      status: 'blocked',
      message: `Blocked by ${block.barrier} (HTTP ${block.httpStatus}).`,
      barrier: block.barrier
    };
  }

  if (!res.ok) {
    return null; // Fall back to generic HTML parsing
  }

  try {
    const json = JSON.parse(res.text);
    const result = parseShopifyProductJson(json, variantId);
    if (result) {
      result.source = 'shopify_json';
    }
    return result;
  } catch {
    return null;
  }
}
