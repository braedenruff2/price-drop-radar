/**
 * Sale, Clearance & Price-Drop Alert Evaluation Engine
 * Includes Fake-Sale / Inflated-MSRP Anchor Scam Protection.
 */

import { assessDealAuthenticity } from './dealAuthenticity.js';

export function evaluateAlert(item, result, options = {}) {
  const cooldownHours = Number(options.alertCooldownHours ?? 12);
  const now = options.now ? new Date(options.now) : new Date();

  if (!result || result.status !== 'ok') {
    return { shouldAlert: false, reasons: [], primaryType: null, authenticity: null };
  }

  const currentPrice = result.currentPrice;
  const previousPrice = item.currentPrice;
  const regularPrice = result.regularPrice ?? item.regularPrice ?? currentPrice;

  // Run Fake-Sale / Inflated-MSRP Anchor Guard BEFORE trusting retailer "Was $X" sale claims
  const authenticity = assessDealAuthenticity({
    title: result.title || item.name,
    currentPrice,
    claimedRegularPrice: regularPrice,
    history: item.history || [],
    isClearance: Boolean(result.isClearance),
    source: result.source || ''
  });

  const reasons = [];
  let primaryType = null;

  // 1. Clearance detected (still suppressed if proven fake anchor vs observed price history)
  if (item.notifyOnClearance !== false && result.isClearance && authenticity.verdict !== 'FAKE_MSRP_ANCHOR') {
    reasons.push('Item marked as CLEARANCE / closeout');
    primaryType = 'clearance';
  }

  // 2. Target price hit (always honored — user chose their real target price!)
  if (
    item.targetPrice !== null &&
    item.targetPrice !== undefined &&
    currentPrice !== null &&
    currentPrice <= item.targetPrice
  ) {
    reasons.push(`Price $${currentPrice.toFixed(2)} hit your target of $${item.targetPrice.toFixed(2)}`);
    primaryType = primaryType || 'target_hit';
  }

  // 3. Significant drop from previous observed price (real observed drop, not retailer's fake "Was" price)
  const minDropPct = Number(item.minDropPercent ?? 10);
  if (
    previousPrice !== null &&
    previousPrice > 0 &&
    currentPrice !== null &&
    currentPrice < previousPrice
  ) {
    const dropPct = ((previousPrice - currentPrice) / previousPrice) * 100;
    if (dropPct >= minDropPct) {
      reasons.push(
        `Dropped ${dropPct.toFixed(1)}% from previous check ($${previousPrice.toFixed(2)} -> $${currentPrice.toFixed(2)})`
      );
      primaryType = primaryType || 'price_drop';
    }
  }

  // 4. Retailer sale / promo vs claimed regular price — BLOCKED if flagged as fake anchor / inflated MSRP!
  if (item.notifyOnSale !== false && result.isOnSale && !authenticity.suppressSaleAlert) {
    if (regularPrice !== null && currentPrice !== null && regularPrice > currentPrice) {
      const pctOff = ((regularPrice - currentPrice) / regularPrice) * 100;
      if (pctOff >= Math.min(minDropPct, 5)) {
        reasons.push(
          `On sale: ${pctOff.toFixed(1)}% off regular price ($${regularPrice.toFixed(2)} -> $${currentPrice.toFixed(2)})`
        );
        primaryType = primaryType || 'on_sale';
      }
    } else if (result.source === 'deal_feed_rss') {
      reasons.push('Matched live deal/sale post on community feed');
      primaryType = primaryType || 'on_sale';
    }
  }

  if (reasons.length === 0) {
    return {
      shouldAlert: false,
      suppressedAsFakeSale: authenticity.suppressSaleAlert && Boolean(result.isOnSale),
      reasons: [],
      primaryType: null,
      authenticity
    };
  }

  // Cooldown / deduplication check:
  // Suppress duplicate alerts during cooldown UNLESS the price dropped even further
  // OR the status upgraded to clearance.
  if (item.lastAlertAt) {
    const elapsedHours = (now.getTime() - new Date(item.lastAlertAt).getTime()) / (1000 * 60 * 60);
    const priceDroppedFurther =
      currentPrice !== null &&
      item.lastAlertPrice !== null &&
      currentPrice < item.lastAlertPrice - 0.01;
    const upgradedToClearance = primaryType === 'clearance' && item.lastAlertType !== 'clearance';

    if (elapsedHours < cooldownHours && !priceDroppedFurther && !upgradedToClearance) {
      return {
        shouldAlert: false,
        suppressedByCooldown: true,
        reasons,
        primaryType,
        authenticity
      };
    }
  }

  const realBaseline =
    authenticity.medianObservedPrice && authenticity.medianObservedPrice > (currentPrice ?? 0)
      ? authenticity.medianObservedPrice
      : regularPrice && regularPrice > (currentPrice ?? 0) && !authenticity.suppressSaleAlert
        ? regularPrice
        : previousPrice;

  const savingsDollars =
    realBaseline !== null && currentPrice !== null && realBaseline > currentPrice
      ? Math.round((realBaseline - currentPrice) * 100) / 100
      : 0;

  const savingsPercent =
    realBaseline && realBaseline > 0 && savingsDollars > 0
      ? Math.round((savingsDollars / realBaseline) * 1000) / 10
      : 0;

  return {
    shouldAlert: true,
    primaryType,
    reasons,
    savingsDollars,
    savingsPercent,
    authenticity
  };
}
