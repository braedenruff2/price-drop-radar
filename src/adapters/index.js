import { getStoreById, matchStoreByUrl } from '../registry/stores.js';
import { checkShopifyUrl } from './shopify.js';
import { checkGenericWebUrl } from './genericWeb.js';
import {
  checkBestBuyItem,
  checkCheapSharkItem,
  checkEbayItem,
  checkKrogerLocalItem
} from './officialApis.js';
import { checkDealFeedRss } from './dealFeedRss.js';
import { fetchWithTimeout } from './utils.js';

/**
 * Built-in deterministic Demo adapter so users can test price drops,
 * clearance transitions, and email alerts locally with zero external dependencies.
 */
function checkDemoItem(item) {
  const demo = item.demoState || {
    regularPrice: 129.99,
    currentPrice: 129.99,
    isOnSale: false,
    isClearance: false,
    localStoreLabel: `Local Demo Store (ZIP ${item.zipCode || '10001'})`
  };

  return {
    status: 'ok',
    source: 'demo_simulator',
    title: item.name,
    currentPrice: demo.currentPrice,
    regularPrice: demo.regularPrice,
    currency: 'USD',
    isOnSale: Boolean(demo.isOnSale || demo.currentPrice < demo.regularPrice),
    isClearance: Boolean(demo.isClearance),
    inStock: true,
    localStoreLabel: demo.localStoreLabel || null,
    saleEvidence: demo.isClearance
      ? `Simulated CLEARANCE markdown: $${demo.currentPrice.toFixed(2)} (was $${demo.regularPrice.toFixed(2)})`
      : demo.currentPrice < demo.regularPrice
        ? `Simulated SALE price: $${demo.currentPrice.toFixed(2)} (was $${demo.regularPrice.toFixed(2)})`
        : `Regular price: $${demo.currentPrice.toFixed(2)}`
  };
}

/**
 * Unified adapter dispatcher.
 */
export async function checkItemPrice(item, config, fetcher = fetchWithTimeout) {
  const adapter = item.adapter || 'auto';

  if (adapter === 'demo') {
    return checkDemoItem(item);
  }
  if (adapter === 'cheapshark_api') {
    return checkCheapSharkItem(item, fetcher);
  }
  if (adapter === 'kroger_api') {
    return checkKrogerLocalItem(item, config, fetcher);
  }
  if (adapter === 'bestbuy_api') {
    return checkBestBuyItem(item, config, fetcher);
  }
  if (adapter === 'ebay_api') {
    return checkEbayItem(item, config, fetcher);
  }
  if (adapter === 'deal_feed_rss') {
    return checkDealFeedRss(item, fetcher);
  }

  // URL-based lookup: check store feasibility registry first!
  const matchedStore = item.url ? matchStoreByUrl(item.url) : getStoreById(item.storeId);
  if (matchedStore && matchedStore.adapter === 'unsupported') {
    return {
      status: 'unsupported_store',
      store: matchedStore,
      message: `${matchedStore.name} cannot be reliably tracked automatically: ${matchedStore.summary}`,
      technicalIssues: matchedStore.technicalIssues,
      recommendedAlternative: matchedStore.recommendedAlternative
    };
  }

  if (matchedStore && matchedStore.adapter === 'kroger_api') {
    return checkKrogerLocalItem(item, config, fetcher);
  }
  if (matchedStore && matchedStore.adapter === 'bestbuy_api') {
    return checkBestBuyItem(item, config, fetcher);
  }
  if (matchedStore && matchedStore.adapter === 'ebay_api') {
    return checkEbayItem(item, config, fetcher);
  }

  if (!item.url) {
    return {
      status: 'error',
      message: 'No product URL or supported API identifier provided.'
    };
  }

  // Try Shopify `.json` endpoint automatically if URL contains `/products/`
  if (adapter === 'shopify' || item.url.includes('/products/')) {
    const shopifyResult = await checkShopifyUrl(item.url, fetcher);
    if (shopifyResult) return shopifyResult;
  }

  return checkGenericWebUrl(item.url, fetcher);
}
