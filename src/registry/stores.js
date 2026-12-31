/**
 * Store Feasibility & Capability Registry
 *
 * Explicitly documents which stores can be checked for online sales,
 * local in-store pricing, and clearance — and which stores CANNOT be
 * reliably determined, along with exact technical reasons.
 */

export const SUPPORT_LEVEL = {
  SUPPORTED: 'supported',
  API_KEY_REQUIRED: 'api_key_required',
  PARTIAL: 'partial',
  UNSUPPORTED: 'unsupported'
};

export const STORE_REGISTRY = [
  // =========================================================================
  // 1. DIRECTLY SUPPORTED (No Paid Scraper / Open Structured Data or Free API)
  // =========================================================================
  {
    id: 'shopify',
    name: 'Shopify Online & Local Specialty Stores',
    category: 'Online & Local Independent',
    domains: ['myshopify.com'],
    adapter: 'shopify',
    onlineSupport: SUPPORT_LEVEL.SUPPORTED,
    localInStoreSaleSupport: SUPPORT_LEVEL.PARTIAL,
    clearanceDetection: SUPPORT_LEVEL.SUPPORTED,
    canDetermineSale: true,
    summary: 'Exposes clean `/products/<handle>.json` with `price`, `compare_at_price`, variants, and tags like `clearance` or `sale`.',
    technicalIssues: [
      'Local brick-and-mortar only clearance racks at independent Shopify shops may not be synced to the online storefront.',
      'Some Shopify merchants disable `.json` endpoints or use third-party cart-level discount apps that only apply at checkout.'
    ],
    recommendedAlternative: 'Works directly in this app via product URL.'
  },
  {
    id: 'generic_schema',
    name: 'Standard Schema.org / WooCommerce Retailers',
    category: 'Online & Mid-Size Retailers',
    domains: [],
    adapter: 'generic_web',
    onlineSupport: SUPPORT_LEVEL.SUPPORTED,
    localInStoreSaleSupport: SUPPORT_LEVEL.UNSUPPORTED,
    clearanceDetection: SUPPORT_LEVEL.PARTIAL,
    canDetermineSale: true,
    summary: 'Works on retailers that serve static HTML with Schema.org JSON-LD (`Product`/`Offer`), OpenGraph price meta tags, or strikethrough regular prices without aggressive bot walls.',
    technicalIssues: [
      'JavaScript-only client-side rendered prices will not appear in plain HTML fetches.',
      'If a site sits behind Cloudflare Turnstile, Akamai, or PerimeterX challenges, automated checks are blocked and reported honestly.',
      'Clearance detection depends on visible keywords or compare-at/strikethrough prices.'
    ],
    recommendedAlternative: 'Paste the product URL to test compatibility automatically.'
  },
  {
    id: 'cheapshark',
    name: 'PC Digital Game Stores (Steam, GOG, Humble, GMG via CheapShark)',
    category: 'Digital / Online',
    domains: ['store.steampowered.com', 'gog.com', 'humblebundle.com', 'cheapshark.com'],
    adapter: 'cheapshark_api',
    onlineSupport: SUPPORT_LEVEL.SUPPORTED,
    localInStoreSaleSupport: SUPPORT_LEVEL.UNSUPPORTED,
    clearanceDetection: SUPPORT_LEVEL.SUPPORTED,
    canDetermineSale: true,
    summary: 'Public, zero-key REST API returning live `normalPrice`, `salePrice`, `isOnSale`, and savings percentage across major PC storefronts.',
    technicalIssues: [
      'Digital storefronts only (not physical local stores).',
      'Rate-limited if polled excessively; hourly polling is safe.'
    ],
    recommendedAlternative: 'Works out of the box with zero API keys.'
  },
  {
    id: 'deal_feed_rss',
    name: 'Community Deal & Clearance Feeds (RedFlagDeals Canada / Slickdeals RSS)',
    category: 'Crowdsourced Online + Local Deals',
    domains: ['redflagdeals.com', 'forums.redflagdeals.com', 'slickdeals.net'],
    adapter: 'deal_feed_rss',
    onlineSupport: SUPPORT_LEVEL.SUPPORTED,
    localInStoreSaleSupport: SUPPORT_LEVEL.PARTIAL,
    clearanceDetection: SUPPORT_LEVEL.SUPPORTED,
    canDetermineSale: true,
    summary: 'Monitors official public RSS deal feeds (including RedFlagDeals Canada Hot Deals) for keywords like MoCA 2.5, PC Optimum diaper/wipe promos, and local grocery sales.',
    technicalIssues: [
      'Crowdsourced rather than deterministic per-store inventory — deals only appear if a human posts them.',
      'Local "YMMV" (Your Mileage May Vary) clearance deals may not apply at your specific store.'
    ],
    recommendedAlternative: 'Best reliable automated feed for Canadian deals alongside daily browser flyer checks.'
  },
  {
    id: 'loblaw_pc',
    name: 'Loblaw / PC Banners (Atlantic Superstore, No Frills, Loblaws, Real Canadian Superstore, Shoppers Drug Mart)',
    category: 'Canadian Local Grocery & Pharmacy (President\'s Choice)',
    domains: ['atlanticsuperstore.ca', 'nofrills.ca', 'loblaws.ca', 'realcanadiansuperstore.ca', 'shoppersdrugmart.ca'],
    adapter: 'unsupported',
    onlineSupport: SUPPORT_LEVEL.PARTIAL,
    localInStoreSaleSupport: SUPPORT_LEVEL.PARTIAL,
    clearanceDetection: SUPPORT_LEVEL.UNSUPPORTED,
    canDetermineSale: false,
    summary: 'No public API; PC Express web pages load store-localized prices via JS/cookies and in-store 30%/50% pink/yellow clearance stickers are POS-only. Weekly sales CAN be viewed via interactive browser (Flipp / PC Express).',
    technicalIssues: [
      'No public developer API for product prices or local inventory.',
      'Prices vary by province and banner (No Frills vs. Atlantic Superstore) and require a selected store session.',
      'Personalized PC Optimum point offers (often the best discount on diapers & PC wipes) require logging into your personal PC Optimum account.',
      'In-store 30%–50% Enjoy Tonight / clearance stickers are applied manually in-store and never synced online.'
    ],
    recommendedAlternative: 'Automated Node checks cannot read JS-localized or POS sticker prices; check weekly flyers interactively in Chrome (Flipp.com + atlanticsuperstore.ca / nofrills.ca in an attached browser session) + PC Optimum app.'
  },
  {
    id: 'sobeys_ca',
    name: 'Sobeys / Safeway / FreshCo / Foodland (Canada)',
    category: 'Canadian Local Grocery',
    domains: ['sobeys.com', 'safeway.ca', 'freshco.com', 'foodland.ca'],
    adapter: 'unsupported',
    onlineSupport: SUPPORT_LEVEL.UNSUPPORTED,
    localInStoreSaleSupport: SUPPORT_LEVEL.PARTIAL,
    clearanceDetection: SUPPORT_LEVEL.UNSUPPORTED,
    canDetermineSale: false,
    summary: 'No public pricing API; weekly flyer sales (e.g. chicken, beef steak, bananas) are published via weekly circulars/Flipp, while in-store markdowns are physical only.',
    technicalIssues: [
      'No open product/price API.',
      'Scene+ member-only weekly specials require checking the weekly flyer or Scene+ app.',
      'In-store meat/produce manager markdowns are never listed online.'
    ],
    recommendedAlternative: 'Monitor weekly flyers via Flipp.com in a daily browser automation.'
  },
  {
    id: 'amazon_ca',
    name: 'Amazon.ca (Canada)',
    category: 'Canadian Online Marketplace',
    domains: ['amazon.ca'],
    adapter: 'unsupported',
    onlineSupport: SUPPORT_LEVEL.PARTIAL,
    localInStoreSaleSupport: SUPPORT_LEVEL.UNSUPPORTED,
    clearanceDetection: SUPPORT_LEVEL.PARTIAL,
    canDetermineSale: false,
    summary: 'Direct scraping hits CAPTCHA/bot challenges and PA-API is affiliate-gated. Best tracked via CamelCamelCamel Canada (ca.camelcamelcamel.com) or Keepa.',
    technicalIssues: [
      'Same PA-API affiliate gating and anti-bot CAPTCHAs as Amazon.com.',
      'Third-party marketplace sellers frequently inflate prices on networking gear like ScreenBeam MoCA 2.5 kits when Amazon direct stock runs low.'
    ],
    recommendedAlternative: 'Set a free price-drop alert directly on ca.camelcamelcamel.com or check interactively in Chrome (automated fetches hit Cloudflare Turnstile HTTP 403).'
  },

  // =========================================================================
  // 2. OFFICIAL API KEY REQUIRED (Reliable & Compliant When Configured)
  // =========================================================================
  {
    id: 'kroger',
    name: 'Kroger Family (Kroger, Ralphs, Fred Meyer, King Soopers, Fry\'s, Harris Teeter, QFC, Smith\'s)',
    category: 'Local Grocery & General Merchandise',
    domains: ['kroger.com', 'ralphs.com', 'fredmeyer.com', 'kingsoopers.com', 'frysfood.com', 'harristeeter.com', 'qfc.com', 'smithsfoodanddrug.com'],
    adapter: 'kroger_api',
    onlineSupport: SUPPORT_LEVEL.API_KEY_REQUIRED,
    localInStoreSaleSupport: SUPPORT_LEVEL.API_KEY_REQUIRED,
    clearanceDetection: SUPPORT_LEVEL.PARTIAL,
    canDetermineSale: true,
    summary: 'Official free Kroger Developer API supports ZIP-code store lookup (`locationId`) and returns exact local `regular` vs `promo` prices!',
    technicalIssues: [
      'Requires free `KROGER_CLIENT_ID` and `KROGER_CLIENT_SECRET` from developer.kroger.com (10,000 calls/day limit).',
      'Returns regular shelf price and weekly promo/loyalty prices, but in-store yellow "Manager\'s Special" / Woohoo clearance stickers are POS-only and NOT in the API.'
    ],
    recommendedAlternative: 'Register free Kroger API credentials in `.env` for reliable local grocery sale alerts.'
  },
  {
    id: 'bestbuy',
    name: 'Best Buy',
    category: 'Online + Local Big-Box Electronics',
    domains: ['bestbuy.com'],
    adapter: 'bestbuy_api',
    onlineSupport: SUPPORT_LEVEL.API_KEY_REQUIRED,
    localInStoreSaleSupport: SUPPORT_LEVEL.API_KEY_REQUIRED,
    clearanceDetection: SUPPORT_LEVEL.API_KEY_REQUIRED,
    canDetermineSale: true,
    summary: 'Official Best Buy Products API returns `regularPrice`, `salePrice`, `onSale`, `clearance`, and local store pickup availability by SKU + ZIP.',
    technicalIssues: [
      'Requires `BESTBUY_API_KEY` from developer.bestbuy.com (approval has tightened for non-affiliate accounts).',
      'Direct HTML scraping of bestbuy.com is blocked by Akamai bot protection.',
      'Physical in-store Open-Box / floor-model markdowns vary by individual unit and are often incomplete via API.'
    ],
    recommendedAlternative: 'Use `BESTBUY_API_KEY` in `.env` or track via Best Buy official app.'
  },
  {
    id: 'ebay',
    name: 'eBay',
    category: 'Online Marketplace',
    domains: ['ebay.com'],
    adapter: 'ebay_api',
    onlineSupport: SUPPORT_LEVEL.API_KEY_REQUIRED,
    localInStoreSaleSupport: SUPPORT_LEVEL.UNSUPPORTED,
    clearanceDetection: SUPPORT_LEVEL.PARTIAL,
    canDetermineSale: true,
    summary: 'Official eBay Browse API supports OAuth lookup of Buy-It-Now prices, original strikethrough prices, and seller markdowns.',
    technicalIssues: [
      'Requires `EBAY_CLIENT_ID` and `EBAY_CLIENT_SECRET` from developer.ebay.com.',
      'Individual seller listings fluctuate rapidly and are mostly online-only.'
    ],
    recommendedAlternative: 'Configure eBay developer credentials in `.env`.'
  },

  // =========================================================================
  // 3. PARTIAL / HEAVILY RESTRICTED (Anti-Bot / Gated API / Hidden Local Clearance)
  // =========================================================================
  {
    id: 'amazon',
    name: 'Amazon',
    category: 'Online Marketplace',
    domains: ['amazon.com', 'amzn.to'],
    adapter: 'unsupported',
    onlineSupport: SUPPORT_LEVEL.PARTIAL,
    localInStoreSaleSupport: SUPPORT_LEVEL.UNSUPPORTED,
    clearanceDetection: SUPPORT_LEVEL.PARTIAL,
    canDetermineSale: false,
    summary: 'Cannot be reliably tracked via direct scraping or without an active Amazon Associates PA-API account.',
    technicalIssues: [
      'Amazon Product Advertising API (PA-API) requires an approved Associates account with ongoing qualifying affiliate sales and forbids building standalone price-tracking databases.',
      'Direct HTTP requests trigger CAPTCHAs and bot challenges.',
      'Lightning Deals, Prime-only discounts, and clippable coupons are personalized/session-dependent.'
    ],
    recommendedAlternative: 'Use Keepa or CamelCamelCamel (which have grandfathered/specialized Amazon tracking infrastructure).'
  },
  {
    id: 'walmart',
    name: 'Walmart',
    category: 'Online + Local Big-Box',
    domains: ['walmart.com'],
    adapter: 'unsupported',
    onlineSupport: SUPPORT_LEVEL.PARTIAL,
    localInStoreSaleSupport: SUPPORT_LEVEL.UNSUPPORTED,
    clearanceDetection: SUPPORT_LEVEL.UNSUPPORTED,
    canDetermineSale: false,
    summary: 'Cannot reliably determine local in-store clearance or scrape product pages without enterprise proxy/browser infrastructure.',
    technicalIssues: [
      'Protected by HUMAN (PerimeterX) WAF that blocks automated HTTP requests with CAPTCHA/Press-and-Hold challenges.',
      'Walmart locked down its legacy local inventory endpoints that tools like BrickSeek historically relied on.',
      'Local in-store yellow-tag clearance and CVP (Customer Value Program) markdowns are store-specific and often differ completely from Walmart.com prices.',
      'Third-party marketplace sellers frequently share the same product page, muddying "on sale" detection.'
    ],
    recommendedAlternative: 'Use the official Walmart mobile app set to your local store (in-store barcode scanner) + Slickdeals RSS keyword alerts.'
  },
  {
    id: 'target',
    name: 'Target',
    category: 'Online + Local Big-Box',
    domains: ['target.com'],
    adapter: 'unsupported',
    onlineSupport: SUPPORT_LEVEL.PARTIAL,
    localInStoreSaleSupport: SUPPORT_LEVEL.UNSUPPORTED,
    clearanceDetection: SUPPORT_LEVEL.UNSUPPORTED,
    canDetermineSale: false,
    summary: 'Cannot reliably determine local in-store red-tag clearance (30%/50%/70% off).',
    technicalIssues: [
      'No public product/inventory API; internal Redsky endpoints are protected by bot management and require store-specific tokens.',
      'Target explicitly does not publish store-specific physical clearance markdowns to Target.com — an item marked 70% off on an endcap still shows regular price online.',
      'Target Circle offers require an authenticated loyalty account to see final sale prices.'
    ],
    recommendedAlternative: 'Use the Target app in-store scanner, Flipp for weekly ads, and Slickdeals/community feeds for clearance alerts.'
  },
  {
    id: 'homedepot',
    name: 'The Home Depot',
    category: 'Online + Local Home Improvement',
    domains: ['homedepot.com'],
    adapter: 'unsupported',
    onlineSupport: SUPPORT_LEVEL.PARTIAL,
    localInStoreSaleSupport: SUPPORT_LEVEL.UNSUPPORTED,
    clearanceDetection: SUPPORT_LEVEL.UNSUPPORTED,
    canDetermineSale: false,
    summary: 'Cannot reliably detect local store yellow-tag / penny clearance or scrape without hitting Akamai WAF blocks.',
    technicalIssues: [
      'Aggressive Akamai bot protection blocks automated HTTP fetches (403/timeout).',
      'Local store pricing is injected via JS/GraphQL tied to a localized store cookie.',
      'In-store clearance cadence (.06, .03, .01 cent markdowns) is deliberately hidden from public web product pages.'
    ],
    recommendedAlternative: 'Check Home Depot Special Buy of the Day online, or inspect yellow tags in-store / community forums.'
  },
  {
    id: 'lowes',
    name: 'Lowe\'s',
    category: 'Online + Local Home Improvement',
    domains: ['lowes.com'],
    adapter: 'unsupported',
    onlineSupport: SUPPORT_LEVEL.PARTIAL,
    localInStoreSaleSupport: SUPPORT_LEVEL.UNSUPPORTED,
    clearanceDetection: SUPPORT_LEVEL.UNSUPPORTED,
    canDetermineSale: false,
    summary: 'Cannot reliably determine local store clearance or automated online pricing.',
    technicalIssues: [
      'Akamai WAF blocks automated scraping.',
      'Prices vary per ZIP code/store and clearance items frequently display "See price in store" or disappear from online listings once marked down locally.'
    ],
    recommendedAlternative: 'Check Lowe\'s app set to your store or Flipp for weekly promotional circulars.'
  },

  // =========================================================================
  // 4. COMPLETELY UNSUPPORTED — CANNOT DETERMINE WHAT IS ON SALE OR CLEARANCE
  // =========================================================================
  {
    id: 'costco',
    name: 'Costco (Warehouse & Costco.com)',
    category: 'Warehouse Club',
    domains: ['costco.com'],
    adapter: 'unsupported',
    onlineSupport: SUPPORT_LEVEL.UNSUPPORTED,
    localInStoreSaleSupport: SUPPORT_LEVEL.UNSUPPORTED,
    clearanceDetection: SUPPORT_LEVEL.UNSUPPORTED,
    canDetermineSale: false,
    summary: 'Cannot determine local warehouse prices, `.97` manager clearance, or `*` discontinued markdowns.',
    technicalIssues: [
      'No public API; Costco.com uses Akamai bot protection and membership-gated "Member Only" pricing.',
      'Costco.com prices include shipping/handling markups and DO NOT match local warehouse prices.',
      'Famous warehouse clearance (`.97` / `.00` / `.88` manager markdowns and death-star `*` closeouts) are strictly warehouse-by-warehouse POS prices and are never published online.'
    ],
    recommendedAlternative: 'Use the official Costco app "Warehouse" tab (limited search) or local Costco deal communities.'
  },
  {
    id: 'samsclub',
    name: 'Sam\'s Club',
    category: 'Warehouse Club',
    domains: ['samsclub.com'],
    adapter: 'unsupported',
    onlineSupport: SUPPORT_LEVEL.UNSUPPORTED,
    localInStoreSaleSupport: SUPPORT_LEVEL.UNSUPPORTED,
    clearanceDetection: SUPPORT_LEVEL.UNSUPPORTED,
    canDetermineSale: false,
    summary: 'Cannot determine local club clearance or member-only Instant Savings automatically.',
    technicalIssues: [
      'No public API; protected by PerimeterX/anti-bot defenses.',
      'Pricing and Instant Savings often require an active logged-in membership session.',
      'Club-specific clearance markdowns (ending in `.x1`) are not exposed via public feeds.'
    ],
    recommendedAlternative: 'Use the Sam\'s Club mobile app Scan & Go / club lookup.'
  },
  {
    id: 'aldi',
    name: 'Aldi',
    category: 'Local Discount Grocery',
    domains: ['aldi.us', 'aldi.com'],
    adapter: 'unsupported',
    onlineSupport: SUPPORT_LEVEL.UNSUPPORTED,
    localInStoreSaleSupport: SUPPORT_LEVEL.UNSUPPORTED,
    clearanceDetection: SUPPORT_LEVEL.UNSUPPORTED,
    canDetermineSale: false,
    summary: 'Cannot determine local shelf prices, Aldi Finds stock, or red-sticker 50%-off clearance.',
    technicalIssues: [
      'No public product or pricing API.',
      'Online shopping is routed through Instacart, which adds delivery/curbside markups and does not mirror in-store shelf prices.',
      'Red-sticker clearance (meat/bakery/Aldi Finds aisle markdowns) is applied manually in-store and never synced to the web.'
    ],
    recommendedAlternative: 'Use Flipp or Aldi\'s weekly ad PDF for upcoming advertised specials.'
  },
  {
    id: 'traderjoes',
    name: 'Trader Joe\'s',
    category: 'Local Specialty Grocery',
    domains: ['traderjoes.com'],
    adapter: 'unsupported',
    onlineSupport: SUPPORT_LEVEL.UNSUPPORTED,
    localInStoreSaleSupport: SUPPORT_LEVEL.UNSUPPORTED,
    clearanceDetection: SUPPORT_LEVEL.UNSUPPORTED,
    canDetermineSale: false,
    summary: 'Cannot track live local inventory, sales, or store closeouts.',
    technicalIssues: [
      'Trader Joe\'s does not operate an online store, transactional catalog, or public inventory API.',
      'They rarely run traditional "sales" and seasonal/discontinued closeouts vary by store with no digital feed.'
    ],
    recommendedAlternative: 'Check Trader Joe\'s Fearless Flyer newsletter manually.'
  },
  {
    id: 'offprice_tjx',
    name: 'TJ Maxx, Marshalls, HomeGoods, Sierra, Ross, Burlington',
    category: 'Off-Price / Treasure-Hunt Retail',
    domains: ['tjmaxx.tjx.com', 'marshalls.com', 'homegoods.com', 'rossstores.com', 'burlington.com'],
    adapter: 'unsupported',
    onlineSupport: SUPPORT_LEVEL.UNSUPPORTED,
    localInStoreSaleSupport: SUPPORT_LEVEL.UNSUPPORTED,
    clearanceDetection: SUPPORT_LEVEL.UNSUPPORTED,
    canDetermineSale: false,
    summary: 'Cannot determine local inventory or red-tag / yellow-tag clearance.',
    technicalIssues: [
      'Inventory is non-standardized ("treasure hunt" lots) — every physical store carries different one-off SKUs.',
      'Red-tag and final yellow-tag clearance cycles are marked manually on physical price tags in-store and are never published online.',
      'Ross and Burlington have virtually no searchable online product catalog.'
    ],
    recommendedAlternative: 'Physical in-store visits only.'
  },
  {
    id: 'regional_grocers',
    name: 'Publix, H-E-B, Wegmans, Meijer, WinCo, Lidl',
    category: 'Regional Grocery Chains',
    domains: ['publix.com', 'heb.com', 'wegmans.com', 'meijer.com', 'wincofoods.com', 'lidl.com'],
    adapter: 'unsupported',
    onlineSupport: SUPPORT_LEVEL.UNSUPPORTED,
    localInStoreSaleSupport: SUPPORT_LEVEL.UNSUPPORTED,
    clearanceDetection: SUPPORT_LEVEL.UNSUPPORTED,
    canDetermineSale: false,
    summary: 'Cannot determine unadvertised in-store clearance or live shelf prices without official APIs.',
    technicalIssues: [
      'None of these chains offer an open public product/pricing API like Kroger does.',
      'WinCo does not even publish online catalog prices at all.',
      'Publix/H-E-B/Wegmans online portals often reflect Instacart/curbside pricing and sit behind bot protection; manager markdowns and BOGO/clearance endcaps vary by store.'
    ],
    recommendedAlternative: 'Use Flipp (aggregates official weekly circulars/BOGO ads) or each chain\'s native loyalty app.'
  },
  {
    id: 'dollar_thrift',
    name: 'Dollar Tree, Five Below, Goodwill, Local Thrift & Mom-and-Pop Stores',
    category: 'Discount / Local Independent',
    domains: ['dollartree.com', 'fivebelow.com', 'goodwill.org'],
    adapter: 'unsupported',
    onlineSupport: SUPPORT_LEVEL.UNSUPPORTED,
    localInStoreSaleSupport: SUPPORT_LEVEL.UNSUPPORTED,
    clearanceDetection: SUPPORT_LEVEL.UNSUPPORTED,
    canDetermineSale: false,
    summary: 'Cannot determine local store stock, color-tag sales, or clearance.',
    technicalIssues: [
      'No real-time SKU-level local store pricing or clearance APIs.',
      'Thrift/independent stores price items individually on the shelf.'
    ],
    recommendedAlternative: 'Sign up for the local store\'s own email list or check weekly color-tag schedules.'
  }
];

export const TECHNICAL_FEASIBILITY_ISSUES = [
  {
    id: 'in-store-pos-gap',
    title: 'In-Store Clearance Exists Only in Local POS Systems',
    severity: 'critical',
    explanation: 'Store managers mark down damaged boxes, seasonal overstock, and expiring food (Walmart CVP yellow tags, Target 30/50/70% red tags, Costco .97, Kroger Woohoo stickers) directly in the local Point-of-Sale register. Retailers intentionally do NOT sync these local markdowns to public websites or APIs.'
  },
  {
    id: 'anti-bot-wafs',
    title: 'Enterprise Anti-Bot Firewalls & CAPTCHAs',
    severity: 'critical',
    explanation: 'Walmart (HUMAN/PerimeterX), Target, Home Depot (Akamai), Lowe\'s (Akamai), Costco (Akamai), and Amazon deploy TLS fingerprinting, behavioral JS challenges, and CAPTCHAs. Plain HTTP requests return 403/429 or challenge pages. Bypassing CAPTCHAs violates site Terms of Service and requires expensive residential proxies + headless browser farms.'
  },
  {
    id: 'api-lockdowns',
    title: 'Retailer API Lockdowns & Affiliate Gating',
    severity: 'high',
    explanation: 'Very few major chains offer open APIs. Kroger is a rare exception with a free public Products+Locations API. Amazon PA-API forbids standalone price trackers and revokes keys without ongoing affiliate sales. Best Buy tightened public API approvals. BrickSeek lost reliable free Walmart/Target inventory feeds when retailers locked down internal mobile/web endpoints.'
  },
  {
    id: 'geo-and-pickup-markup',
    title: 'ZIP-Code Geo-Pricing & Online vs. Shelf Markups',
    severity: 'high',
    explanation: 'Grocery and big-box prices vary by store ZIP code. Furthermore, online/Instacart/delivery prices (e.g., Costco.com, Aldi via Instacart, Publix delivery) are frequently 5%–20% higher than physical in-store shelf prices, creating false negatives or misleading drop alerts.'
  },
  {
    id: 'dynamic-and-member-pricing',
    title: 'Personalized, Loyalty-Gated & Checkout-Only Discounts',
    severity: 'medium',
    explanation: 'Prices behind Target Circle, Amazon Prime/clippable coupons, Costco Member-Only paywalls, or cart-level promo codes ("See price in cart") are invisible to unauthenticated automated checks.'
  },
  {
    id: 'inventory-lag',
    title: 'Phantom Clearance Inventory ("Ghost Stock")',
    severity: 'medium',
    explanation: 'Even when an API reports 1–2 units of a clearance item in stock locally, shrinkage (theft), misplaced items, or delayed nightly inventory syncs mean the shelf is frequently empty by the time you drive there.'
  },
  {
    id: 'email-deliverability',
    title: 'Email Sending & Spam Filtering (SMTP)',
    severity: 'low',
    explanation: 'Sending automated emails requires valid SMTP credentials (such as a Gmail App Password or transactional provider like Resend/SendGrid) with proper authentication so alerts do not land in spam. This app supports both real SMTP and a zero-config Local Outbox preview mode.'
  }
];

/**
 * Look up a store profile by URL or store ID.
 */
export function matchStoreByUrl(rawUrl) {
  if (!rawUrl) return null;
  let hostname = '';
  try {
    hostname = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }

  for (const store of STORE_REGISTRY) {
    if (store.domains.some((d) => hostname === d || hostname.endsWith(`.${d}`))) {
      return store;
    }
  }

  // Fallback for arbitrary websites: attempt generic Schema.org / Shopify detection
  return STORE_REGISTRY.find((s) => s.id === 'generic_schema');
}

export function getStoreById(id) {
  return STORE_REGISTRY.find((s) => s.id === id) || null;
}

export function getUnsupportedStores() {
  return STORE_REGISTRY.filter((s) => !s.canDetermineSale);
}

export function getSupportedStores() {
  return STORE_REGISTRY.filter((s) => s.canDetermineSale);
}
