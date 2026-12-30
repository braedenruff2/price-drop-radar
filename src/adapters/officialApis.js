import { fetchWithTimeout, parseMoney } from './utils.js';

// ===========================================================================
// 1. CheapShark Public API (Free, zero API key — live online game deals)
// ===========================================================================
export async function checkCheapSharkItem(item, fetcher = fetchWithTimeout) {
  const query = item.keyword || item.skuOrUpc || item.name;
  if (!query) {
    return { status: 'error', message: 'Provide a game title or CheapShark deal/game ID.' };
  }

  const url = `https://www.cheapshark.com/api/1.0/deals?title=${encodeURIComponent(query)}&exact=0&sortBy=DealRating&pageSize=10`;
  const res = await fetcher(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) {
    return { status: 'error', message: `CheapShark API returned HTTP ${res.status}.` };
  }

  let deals;
  try {
    deals = JSON.parse(res.text);
  } catch {
    return { status: 'error', message: 'Invalid JSON from CheapShark API.' };
  }

  if (!Array.isArray(deals) || deals.length === 0) {
    return { status: 'parse_failed', message: `No matching listings found for "${query}".` };
  }

  const normalizedQuery = query.trim().toLowerCase();
  const exactMatches = deals.filter((d) => String(d.title || '').trim().toLowerCase() === normalizedQuery);
  const candidates = exactMatches.length > 0 ? exactMatches : deals;
  const best = candidates.reduce((lowest, cur) =>
    (parseMoney(cur.salePrice) ?? Infinity) < (parseMoney(lowest.salePrice) ?? Infinity) ? cur : lowest
  );
  const currentPrice = parseMoney(best.salePrice);
  const regularPrice = parseMoney(best.normalPrice) ?? currentPrice;
  const savings = Number(best.savings || 0);
  const isOnSale = best.isOnSale === '1' || (regularPrice > currentPrice);
  const isClearance = isOnSale && savings >= 70;

  return {
    status: 'ok',
    source: 'cheapshark_api',
    title: best.title || item.name,
    currentPrice,
    regularPrice,
    currency: 'USD',
    isOnSale,
    isClearance,
    inStock: true,
    resolvedUrl: best.dealID ? `https://www.cheapshark.com/redirect?dealID=${best.dealID}` : item.url,
    saleEvidence: isOnSale
      ? `Live API deal: $${currentPrice.toFixed(2)} (was $${regularPrice.toFixed(2)}, ${Math.round(savings)}% off)`
      : `Regular price $${currentPrice.toFixed(2)} (not currently on sale)`
  };
}

// ===========================================================================
// 2. Kroger Official Developer API (Local Store Regular + Promo Prices)
// ===========================================================================
async function getKrogerToken(clientId, clientSecret, fetcher = fetchWithTimeout) {
  const creds = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const res = await fetcher('https://api.kroger.com/v1/connect/oauth2/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${creds}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: 'grant_type=client_credentials&scope=product.compact'
  });
  if (!res.ok) {
    throw new Error(`Kroger OAuth failed (HTTP ${res.status})`);
  }
  const data = JSON.parse(res.text);
  return data.access_token;
}

export async function checkKrogerLocalItem(item, config, fetcher = fetchWithTimeout) {
  const { krogerClientId, krogerClientSecret } = config.apis;
  if (!krogerClientId || !krogerClientSecret) {
    return {
      status: 'needs_api_key',
      message:
        'Kroger Official API credentials missing. Register a free developer app at https://developer.kroger.com and set KROGER_CLIENT_ID & KROGER_CLIENT_SECRET in .env to fetch real local store shelf & promo prices.'
    };
  }

  const zip = item.zipCode || config.defaultZipCode || '10001';
  const token = await getKrogerToken(krogerClientId, krogerClientSecret, fetcher);

  // Step 1: Find nearest Kroger-family store for ZIP code
  const locRes = await fetcher(
    `https://api.kroger.com/v1/locations?filter.zipCode.near=${encodeURIComponent(zip)}&filter.limit=1`,
    { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } }
  );
  if (!locRes.ok) {
    return { status: 'error', message: `Kroger Locations API failed (HTTP ${locRes.status}).` };
  }
  const locJson = JSON.parse(locRes.text);
  const store = locJson?.data?.[0];
  if (!store) {
    return { status: 'parse_failed', message: `No Kroger-family store found near ZIP ${zip}.` };
  }

  // Step 2: Query product by UPC or search term at that exact locationId
  const queryParam = item.skuOrUpc
    ? `filter.productId=${encodeURIComponent(item.skuOrUpc.padStart(13, '0'))}`
    : `filter.term=${encodeURIComponent(item.keyword || item.name)}`;

  const prodRes = await fetcher(
    `https://api.kroger.com/v1/products?${queryParam}&filter.locationId=${encodeURIComponent(store.locationId)}&filter.limit=1`,
    { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } }
  );
  if (!prodRes.ok) {
    return { status: 'error', message: `Kroger Products API failed (HTTP ${prodRes.status}).` };
  }
  const prodJson = JSON.parse(prodRes.text);
  const product = prodJson?.data?.[0];
  const priceObj = product?.items?.[0]?.price;
  if (!product || !priceObj) {
    return { status: 'parse_failed', message: 'Product or local price not found at nearest Kroger store.' };
  }

  const regularPrice = parseMoney(priceObj.regular);
  const promoPrice = parseMoney(priceObj.promo);
  const hasPromo = promoPrice !== null && promoPrice > 0 && regularPrice !== null && promoPrice < regularPrice;
  const currentPrice = hasPromo ? promoPrice : regularPrice;
  const discountPct = hasPromo ? Math.round(((regularPrice - currentPrice) / regularPrice) * 100) : 0;

  return {
    status: 'ok',
    source: 'kroger_official_api',
    title: product.description || item.name,
    currentPrice,
    regularPrice,
    currency: 'USD',
    isOnSale: hasPromo,
    isClearance: false, // Kroger API does not expose in-store yellow Woohoo clearance tags
    inStock: product.items?.[0]?.inventory?.stockLevel !== 'TEMPORARILY_OUT_OF_STOCK',
    localStoreLabel: `${store.name} (${store.address?.city || ''}, ${store.address?.state || ''} ${zip})`,
    saleEvidence: hasPromo
      ? `Local store promo price $${currentPrice.toFixed(2)} vs regular $${regularPrice.toFixed(2)} (${discountPct}% off). Note: physical manager clearance stickers are not in API.`
      : `Local store regular price $${currentPrice.toFixed(2)} (no digital promo active).`
  };
}

// ===========================================================================
// 3. Best Buy Official Products API (Online + Local Store Pickup)
// ===========================================================================
export async function checkBestBuyItem(item, config, fetcher = fetchWithTimeout) {
  const apiKey = config.apis.bestBuyApiKey;
  if (!apiKey) {
    return {
      status: 'needs_api_key',
      message:
        'Best Buy API key missing. Set BESTBUY_API_KEY in .env (from developer.bestbuy.com). Direct scraping of bestbuy.com is blocked by Akamai WAF.'
    };
  }

  let sku = item.skuOrUpc;
  if (!sku && item.url) {
    const m = item.url.match(/skuId=(\d+)/i) || item.url.match(/\/(\d{7})\.p/i);
    if (m) sku = m[1];
  }
  if (!sku) {
    return { status: 'error', message: 'Provide a Best Buy 7-digit SKU or product URL containing a SKU.' };
  }

  const endpoint = `https://api.bestbuy.com/v1/products/${encodeURIComponent(sku)}.json?apiKey=${encodeURIComponent(apiKey)}&show=sku,name,regularPrice,salePrice,onSale,clearance,inStoreAvailability,onlineAvailability,url`;
  const res = await fetcher(endpoint, { headers: { Accept: 'application/json' } });
  if (!res.ok) {
    return { status: 'error', message: `Best Buy API returned HTTP ${res.status}.` };
  }
  const prod = JSON.parse(res.text);
  const currentPrice = parseMoney(prod.salePrice ?? prod.regularPrice);
  const regularPrice = parseMoney(prod.regularPrice ?? prod.salePrice);
  const isOnSale = Boolean(prod.onSale) || (regularPrice > currentPrice);
  const isClearance = Boolean(prod.clearance);

  return {
    status: 'ok',
    source: 'bestbuy_official_api',
    title: prod.name || item.name,
    currentPrice,
    regularPrice,
    currency: 'USD',
    isOnSale,
    isClearance,
    inStock: Boolean(prod.inStoreAvailability || prod.onlineAvailability),
    resolvedUrl: prod.url || item.url,
    localStoreLabel: item.zipCode ? `Best Buy (ZIP ${item.zipCode} / In-Store: ${prod.inStoreAvailability ? 'Available' : 'Check Store'})` : null,
    saleEvidence: isClearance
      ? `Best Buy API flags CLEARANCE: $${currentPrice.toFixed(2)} (reg $${regularPrice.toFixed(2)})`
      : isOnSale
        ? `Best Buy API flags ON SALE: $${currentPrice.toFixed(2)} (reg $${regularPrice.toFixed(2)})`
        : `Regular price $${currentPrice.toFixed(2)}`
  };
}

// ===========================================================================
// 4. eBay Official Browse API
// ===========================================================================
export async function checkEbayItem(item, config, fetcher = fetchWithTimeout) {
  const { ebayClientId, ebayClientSecret } = config.apis;
  if (!ebayClientId || !ebayClientSecret) {
    return {
      status: 'needs_api_key',
      message:
        'eBay API credentials missing. Set EBAY_CLIENT_ID and EBAY_CLIENT_SECRET in .env (from developer.ebay.com).'
    };
  }

  const creds = Buffer.from(`${ebayClientId}:${ebayClientSecret}`).toString('base64');
  const tokenRes = await fetcher('https://api.ebay.com/identity/v1/oauth2/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${creds}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: 'grant_type=client_credentials&scope=https://api.ebay.com/oauth/api_scope'
  });
  if (!tokenRes.ok) {
    return { status: 'error', message: `eBay OAuth failed (HTTP ${tokenRes.status}).` };
  }
  const { access_token: token } = JSON.parse(tokenRes.text);

  const query = item.keyword || item.skuOrUpc || item.name;
  const searchRes = await fetcher(
    `https://api.ebay.com/buy/browse/v1/item_summary/search?q=${encodeURIComponent(query)}&filter=buyingOptions:{FIXED_PRICE}&sort=price&limit=3`,
    { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } }
  );
  if (!searchRes.ok) {
    return { status: 'error', message: `eBay Browse API failed (HTTP ${searchRes.status}).` };
  }
  const json = JSON.parse(searchRes.text);
  const first = json?.itemSummaries?.[0];
  if (!first) {
    return { status: 'parse_failed', message: `No fixed-price eBay listings found for "${query}".` };
  }

  const currentPrice = parseMoney(first.price?.value);
  const regularPrice = parseMoney(first.marketingPrice?.originalPrice?.value) || currentPrice;
  const isOnSale = regularPrice > currentPrice;

  return {
    status: 'ok',
    source: 'ebay_browse_api',
    title: first.title || item.name,
    currentPrice,
    regularPrice,
    currency: first.price?.currency || 'USD',
    isOnSale,
    isClearance: false,
    inStock: true,
    resolvedUrl: first.itemWebUrl || item.url,
    saleEvidence: isOnSale
      ? `eBay markdown: $${currentPrice.toFixed(2)} (was $${regularPrice.toFixed(2)})`
      : `Lowest Buy-It-Now match: $${currentPrice.toFixed(2)}`
  };
}
