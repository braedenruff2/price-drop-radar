import { DEFAULT_DEAL_FEED_URL } from './adapters/dealFeedRss.js';

export function seedInitialDataIfEmpty(store) {
  if (store.listItems().length > 0) return;

  // 1. ScreenBeam MoCA 2.5 Starter Kit (~$220 CAD ECB7250K02 / ECB6250K02)
  store.addItem({
    name: 'ScreenBeam MoCA 2.5 Starter Kit (ECB7250K02 / 2-Pack, ~$220 CAD)',
    adapter: 'deal_feed_rss',
    storeId: 'deal_feed_rss',
    storeName: 'RedFlagDeals Hot Deals RSS (Canada)',
    url: DEFAULT_DEAL_FEED_URL,
    keyword: 'screenbeam|moca 2.5|ecb7250|ecb6250|gocoax',
    zipCode: 'B3H 4R2',
    targetPrice: 185.0,
    minDropPercent: 10
  });

  // 2. President's Choice (PC) Baby Wet Wipes
  store.addItem({
    name: "President's Choice (PC) Baby Wet Wipes (300-ct ~$7.49 reg / $5.50 sale; 1,200-ct ~$20)",
    adapter: 'deal_feed_rss',
    storeId: 'deal_feed_rss',
    storeName: 'RedFlagDeals Hot Deals RSS + Daily Browser Flyer Target',
    url: DEFAULT_DEAL_FEED_URL,
    keyword: 'pc wipes|baby wipes|president\'s choice wipes',
    zipCode: 'B3H 4R2',
    targetPrice: 5.5,
    minDropPercent: 15
  });

  // 3. Diapers (PC / Atlantic Superstore / No Frills / Canadian Flyers)
  store.addItem({
    name: 'Diapers (PC / Superstore / No Frills / Flyers)',
    adapter: 'deal_feed_rss',
    storeId: 'deal_feed_rss',
    storeName: 'RedFlagDeals Hot Deals RSS + Daily Browser Flyer Target',
    url: DEFAULT_DEAL_FEED_URL,
    keyword: 'diapers|huggies|pampers|sleepovers',
    zipCode: 'B3H 4R2',
    minDropPercent: 15
  });

  // 4. Bananas (Cooking Staple — Weekly Flyers)
  store.addItem({
    name: 'Bananas (Standard Cooking Staple — Weekly Flyers)',
    adapter: 'deal_feed_rss',
    storeId: 'deal_feed_rss',
    storeName: 'RedFlagDeals / Weekly Flyer Watch',
    url: DEFAULT_DEAL_FEED_URL,
    keyword: 'bananas',
    zipCode: 'B3H 4R2',
    targetPrice: 0.69,
    minDropPercent: 10
  });

  // 5. Chicken (Cooking Staple — Weekly Flyers)
  store.addItem({
    name: 'Chicken — Breasts / Thighs / Whole (Weekly Flyers)',
    adapter: 'deal_feed_rss',
    storeId: 'deal_feed_rss',
    storeName: 'RedFlagDeals / Weekly Flyer Watch',
    url: DEFAULT_DEAL_FEED_URL,
    keyword: 'chicken breast|chicken thighs|whole chicken',
    zipCode: 'B3H 4R2',
    targetPrice: 4.99,
    minDropPercent: 15
  });

  // 6. Beef Steak (Cooking Staple — Weekly Flyers)
  store.addItem({
    name: 'Beef Steak — Striploin / Ribeye / Sirloin (Weekly Flyers)',
    adapter: 'deal_feed_rss',
    storeId: 'deal_feed_rss',
    storeName: 'RedFlagDeals / Weekly Flyer Watch',
    url: DEFAULT_DEAL_FEED_URL,
    keyword: 'beef steak|ribeye|striploin|sirloin steak',
    zipCode: 'B3H 4R2',
    targetPrice: 9.99,
    minDropPercent: 15
  });

  // 7. Interactive Demo item so user can 1-click test email alerts anytime
  store.addItem({
    name: 'ScreenBeam ECB7250K02 (Demo Email Alert Tester)',
    adapter: 'demo',
    storeId: 'generic_schema',
    storeName: 'Demo Canadian Retailer',
    url: 'https://ca.camelcamelcamel.com/search?sq=ScreenBeam+ECB7250',
    zipCode: 'B3H 4R2',
    targetPrice: 185.0,
    minDropPercent: 10,
    demoState: {
      regularPrice: 219.99,
      currentPrice: 219.99,
      isOnSale: false,
      isClearance: false,
      localStoreLabel: 'Atlantic Canada Baseline (CAD)'
    }
  });
}
