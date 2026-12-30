/**
 * PDRScamGuard — Offline Fake-Sale / Inflated-MSRP Anchor Scam Detector
 * Catches traps like "Immersion Blender — Was $180, Now $45 (75% OFF!)"
 */
(function (root) {
  const BENCHMARKS_CAD = [
    { pattern: /\b(immersion|hand)\s+blender\b/i, category: 'Immersion Blender', typicalLow: 30, typicalHigh: 95, brands: ['braun', 'cuisinart', 'kitchenaid', 'breville', 'vitamix', 'bamix', 'ninja'] },
    { pattern: /\bair\s+fryer\b/i, category: 'Air Fryer', typicalLow: 60, typicalHigh: 190, brands: ['ninja', 'cosori', 'instant', 'philips', 'cuisinart', 'breville'] },
    { pattern: /\b(cordless\s+)?(drill|impact\s+driver)\b/i, category: 'Cordless Drill / Driver', typicalLow: 80, typicalHigh: 260, brands: ['dewalt', 'milwaukee', 'makita', 'ryobi', 'bosch', 'ridgid'] },
    { pattern: /\bmoca\s*2\.5\b/i, category: 'MoCA 2.5 Adapter Kit', typicalLow: 130, typicalHigh: 230, brands: ['screenbeam', 'gocoax', 'hitron', 'translite', 'asus'] },
    { pattern: /\b(baby\s+)?(wet\s+)?wipes\b/i, category: 'Baby Wet Wipes', typicalLow: 4, typicalHigh: 30, brands: ["president's choice", 'pc', 'huggies', 'pampers', 'waterwipes', 'kirkland'] },
    { pattern: /\bdiapers?\b/i, category: 'Diapers', typicalLow: 12, typicalHigh: 55, brands: ["president's choice", 'pc', 'huggies', 'pampers', 'rascal', 'royale', 'kirkland'] },
    { pattern: /\bchef'?s?\s+knife\b/i, category: 'Chef Knife', typicalLow: 30, typicalHigh: 180, brands: ['victorinox', 'zwilling', 'wusthof', 'shun', 'global', 'mercer'] },
    { pattern: /\brobot\s+vacuum\b/i, category: 'Robot Vacuum', typicalLow: 180, typicalHigh: 900, brands: ['roborock', 'irobot', 'roomba', 'eufy', 'dreame', 'shark'] }
  ];

  function median(nums) {
    const a = nums.filter((n) => typeof n === 'number' && Number.isFinite(n)).sort((x, y) => x - y);
    if (!a.length) return null;
    const m = Math.floor(a.length / 2);
    return a.length % 2 === 0 ? (a[m - 1] + a[m]) / 2 : a[m];
  }

  function audit({ title = '', currentPrice, claimedRegularPrice = null, history = [] }) {
    const cur = Number(currentPrice);
    const reg = claimedRegularPrice ? Number(claimedRegularPrice) : null;
    const flags = [];
    let verdict = 'GENUINE';

    const claimedDiscountPct =
      reg && Number.isFinite(cur) && reg > cur ? Math.round(((reg - cur) / reg) * 1000) / 10 : 0;

    const histPrices = (Array.isArray(history) ? history : [])
      .map((h) => Number(h.price))
      .filter((n) => Number.isFinite(n));
    const med = median(histPrices);

    if (histPrices.length >= 3 && med && med > 0) {
      const realDropPct = Math.round(((med - cur) / med) * 1000) / 10;
      if (claimedDiscountPct >= 30 && realDropPct < 5) {
        verdict = 'FAKE_MSRP_ANCHOR';
        flags.push(`Claimed ${claimedDiscountPct}% off ($${reg.toFixed(2)} -> $${cur.toFixed(2)}), but 5Y/observed median street price is $${med.toFixed(2)} (${realDropPct}% real difference).`);
      }
      return { verdict, claimedDiscountPct, medianObserved: med, realDropPct, flags };
    }

    const bench = BENCHMARKS_CAD.find((b) => b.pattern.test(title));
    const hasKnownBrand = bench ? bench.brands.some((b) => title.toLowerCase().includes(b)) : false;

    if (bench && reg && Number.isFinite(cur)) {
      const inflated = reg > bench.typicalHigh * 1.5;
      const normalStreet = cur >= bench.typicalLow && cur <= bench.typicalHigh;
      if (inflated && normalStreet && !hasKnownBrand && claimedDiscountPct >= 50) {
        verdict = 'FAKE_MSRP_ANCHOR';
        flags.push(`Likely fake anchor MSRP for ${bench.category}: "$${reg.toFixed(2)}" is far above typical Canadian street prices ($${bench.typicalLow}–$${bench.typicalHigh}), while $${cur.toFixed(2)} is just everyday pricing.`);
      } else if (inflated && claimedDiscountPct >= 60) {
        verdict = 'UNVERIFIED_DISCOUNT';
        flags.push(`Claimed ${claimedDiscountPct}% off $${reg.toFixed(2)} exceeds typical ${bench.category} range ($${bench.typicalLow}–$${bench.typicalHigh}). Verify against 5-year history before buying.`);
      }
    } else if (claimedDiscountPct >= 65) {
      verdict = 'UNVERIFIED_DISCOUNT';
      flags.push(`Extreme claimed discount (${claimedDiscountPct}% off) with no price history to verify it.`);
    }

    return { verdict, claimedDiscountPct, medianObserved: med, flags };
  }

  const api = { audit, BENCHMARKS_CAD };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PDRScamGuard = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
