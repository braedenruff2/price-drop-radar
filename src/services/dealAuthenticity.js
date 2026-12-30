/**
 * Fake-Sale / Inflated-MSRP Anchor Scam Guard
 *
 * Catches classic e-commerce "anchor pricing" traps like:
 *   "Immersion Blender — Was $180, Now $45 (75% OFF!)"
 * where nobody ever buys the item at $180 and $45 is just its normal street price.
 */

// Realistic typical Canadian street-price ranges (CAD) for common categories
// used as a sanity check when no local price history exists yet.
const CATEGORY_STREET_BENCHMARKS_CAD = [
  { pattern: /\b(immersion|hand)\s+blender\b/i, category: 'Immersion Blender', typicalLow: 30, typicalHigh: 95, reputableBrands: ['braun', 'cuisinart', 'kitchenaid', 'breville', 'vitamix', 'bamix', 'ninja'] },
  { pattern: /\bair\s+fryer\b/i, category: 'Air Fryer', typicalLow: 60, typicalHigh: 190, reputableBrands: ['ninja', 'cosori', 'instant', 'philips', 'cuisinart', 'breville'] },
  { pattern: /\b(cordless\s+)?(drill|impact\s+driver)\b/i, category: 'Cordless Drill / Driver', typicalLow: 80, typicalHigh: 260, reputableBrands: ['dewalt', 'milwaukee', 'makita', 'ryobi', 'bosch', 'ridgid'] },
  { pattern: /\bmoca\s*2\.5\b/i, category: 'MoCA 2.5 Adapter Kit', typicalLow: 130, typicalHigh: 230, reputableBrands: ['screenbeam', 'gocoax', 'hitron', 'translite', 'asus'] },
  { pattern: /\b(baby\s+)?(wet\s+)?wipes\b/i, category: 'Baby Wet Wipes', typicalLow: 4, typicalHigh: 30, reputableBrands: ['president\'s choice', 'pc', 'huggies', 'pampers', 'waterwipes', 'kirkland', 'rascal'] },
  { pattern: /\bdiapers?\b/i, category: 'Diapers', typicalLow: 12, typicalHigh: 55, reputableBrands: ['president\'s choice', 'pc', 'huggies', 'pampers', 'rascal', 'royale', 'kirkland'] },
  { pattern: /\bchef'?s?\s+knife\b/i, category: 'Chef Knife', typicalLow: 30, typicalHigh: 180, reputableBrands: ['victorinox', 'zwilling', 'wusthof', 'shun', 'global', 'mercer'] },
  { pattern: /\brobot\s+vacuum\b/i, category: 'Robot Vacuum', typicalLow: 180, typicalHigh: 900, reputableBrands: ['roborock', 'irobot', 'roomba', 'eufy', 'dreame', 'shark'] },
  { pattern: /\bwireless\s+(earbuds|headphones)\b/i, category: 'Wireless Audio', typicalLow: 35, typicalHigh: 380, reputableBrands: ['sony', 'bose', 'apple', 'samsung', 'sennheiser', 'anker', 'soundcore', 'jabra'] }
];

export function computeMedian(values = []) {
  const nums = values.filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (nums.length === 0) return null;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 === 0 ? (nums[mid - 1] + nums[mid]) / 2 : nums[mid];
}

export function findCategoryBenchmark(text = '') {
  for (const bench of CATEGORY_STREET_BENCHMARKS_CAD) {
    if (bench.pattern.test(text)) return bench;
  }
  return null;
}

/**
 * Evaluate whether a claimed "sale" / "Was $X -> Now $Y" discount looks genuine
 * or like an inflated-MSRP fake anchor discount.
 */
export function assessDealAuthenticity({
  title = '',
  currentPrice = null,
  claimedRegularPrice = null,
  history = [],
  isClearance = false,
  source = ''
}) {
  const flags = [];
  let verdict = 'GENUINE'; // GENUINE | UNVERIFIED_DISCOUNT | FAKE_MSRP_ANCHOR
  let suppressSaleAlert = false;

  const historyPrices = (Array.isArray(history) ? history : [])
    .map((h) => h?.price)
    .filter((p) => typeof p === 'number' && Number.isFinite(p));

  const medianObservedPrice = computeMedian(historyPrices);
  const maxObservedPrice = historyPrices.length > 0 ? Math.max(...historyPrices) : null;
  const minObservedPrice = historyPrices.length > 0 ? Math.min(...historyPrices) : null;

  const claimedDiscountPct =
    claimedRegularPrice && currentPrice !== null && claimedRegularPrice > currentPrice
      ? Math.round(((claimedRegularPrice - currentPrice) / claimedRegularPrice) * 1000) / 10
      : 0;

  // LAYER 1: Observed Historical Street-Price Check (strongest anti-scam signal)
  if (historyPrices.length >= 3 && currentPrice !== null && medianObservedPrice !== null && medianObservedPrice > 0) {
    const realDropFromMedianPct = Math.round(((medianObservedPrice - currentPrice) / medianObservedPrice) * 1000) / 10;

    // Store claims huge discount (e.g. >= 30% off), yet current price is basically the same as (or above!) its usual street price
    if (claimedDiscountPct >= 30 && realDropFromMedianPct < 5) {
      verdict = 'FAKE_MSRP_ANCHOR';
      suppressSaleAlert = true;
      flags.push(
        `Claimed ${claimedDiscountPct}% off ($${claimedRegularPrice.toFixed(2)} -> $${currentPrice.toFixed(2)}), ` +
          `but observed median street price is $${medianObservedPrice.toFixed(2)} (real drop: ${realDropFromMedianPct}%). Likely perpetual fake anchor MSRP.`
      );
    }

    // Store's claimed "Was" price has NEVER even been seen in our history (more than 40% above highest ever seen)
    if (claimedRegularPrice && maxObservedPrice && claimedRegularPrice > maxObservedPrice * 1.4 && realDropFromMedianPct < 10) {
      verdict = 'FAKE_MSRP_ANCHOR';
      suppressSaleAlert = true;
      flags.push(
        `Claimed regular price $${claimedRegularPrice.toFixed(2)} is far above highest observed price ($${maxObservedPrice.toFixed(2)}).`
      );
    }

    return {
      verdict,
      isSuspicious: verdict !== 'GENUINE',
      suppressSaleAlert,
      claimedDiscountPct,
      medianObservedPrice,
      minObservedPrice,
      realDropFromMedianPct,
      flags
    };
  }

  // LAYER 2: First-check / No-History Category & Extreme-Discount Sanity Check
  const bench = findCategoryBenchmark(title);
  const lowerTitle = String(title || '').toLowerCase();
  const hasReputableBrand = bench
    ? bench.reputableBrands.some((b) => lowerTitle.includes(b))
    : false;

  if (bench && claimedRegularPrice && currentPrice !== null) {
    // Classic scam example: generic Immersion Blender "Was $180, Now $45"
    // Claimed regular price is far above typical category ceiling while current price sits right in the normal street range!
    const inflatedVsCategory = claimedRegularPrice > bench.typicalHigh * 1.5;
    const currentIsNormalStreet = currentPrice >= bench.typicalLow && currentPrice <= bench.typicalHigh;

    if (inflatedVsCategory && currentIsNormalStreet && !hasReputableBrand && claimedDiscountPct >= 50) {
      verdict = 'FAKE_MSRP_ANCHOR';
      suppressSaleAlert = true;
      flags.push(
        `Suspicious fake anchor for ${bench.category}: claimed regular price $${claimedRegularPrice.toFixed(2)} is far above typical Canadian street prices ($${bench.typicalLow}–$${bench.typicalHigh}), while $${currentPrice.toFixed(2)} is normal everyday pricing.`
      );
    } else if (inflatedVsCategory && claimedDiscountPct >= 60) {
      verdict = 'UNVERIFIED_DISCOUNT';
      suppressSaleAlert = true;
      flags.push(
        `Claimed ${claimedDiscountPct}% discount off $${claimedRegularPrice.toFixed(2)} exceeds typical ${bench.category} range ($${bench.typicalLow}–$${bench.typicalHigh}). Waiting for price history or target price before trusting.`
      );
    }
  }

  // LAYER 3: Generic Extreme Claimed Discount without Historical Proof (for unknown products/brands)
  const trustedOfficialApi = ['kroger_official_api', 'bestbuy_official_api', 'cheapshark_api', 'demo_simulator'].includes(source);
  if (verdict === 'GENUINE' && !trustedOfficialApi && claimedDiscountPct >= 65 && !isClearance) {
    verdict = 'UNVERIFIED_DISCOUNT';
    suppressSaleAlert = true;
    flags.push(
      `Extreme claimed discount (${claimedDiscountPct}% off) with no price history yet. Suppressed fake-sale alert until real street price is verified or your target price is hit.`
    );
  }

  return {
    verdict,
    isSuspicious: verdict !== 'GENUINE',
    suppressSaleAlert,
    claimedDiscountPct,
    medianObservedPrice,
    minObservedPrice,
    realDropFromMedianPct: null,
    categoryBenchmark: bench ? { category: bench.category, typicalLow: bench.typicalLow, typicalHigh: bench.typicalHigh } : null,
    flags
  };
}
