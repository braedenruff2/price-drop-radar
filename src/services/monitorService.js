import { checkItemPrice } from '../adapters/index.js';
import { evaluateAlert } from './alertEngine.js';
import { renderAlertEmail } from './emailService.js';

export class MonitorService {
  constructor({ store, emailService, config, fetcher = undefined }) {
    this.store = store;
    this.emailService = emailService;
    this.config = config;
    this.fetcher = fetcher;
  }

  async checkOne(itemId) {
    const item = this.store.getItem(itemId);
    if (!item) {
      throw new Error(`Item ${itemId} not found`);
    }

    const nowIso = new Date().toISOString();
    let result;
    try {
      result = await checkItemPrice(item, this.config, this.fetcher);
    } catch (err) {
      result = {
        status: 'error',
        message: err.message || 'Unexpected error during price check'
      };
    }

    const settings = this.store.getSettings();
    const evaluation = evaluateAlert(item, result, {
      alertCooldownHours: settings.alertCooldownHours ?? 12
    });

    let emailRecord = null;
    if (evaluation.shouldAlert) {
      const recipient = item.alertEmail || settings.alertToEmail || this.config.email.to;
      const emailPayload = renderAlertEmail({ item, result, evaluation, to: recipient });
      emailRecord = await this.emailService.sendEmail({
        ...emailPayload,
        metadata: {
          itemId: item.id,
          storeName: item.storeName,
          primaryType: evaluation.primaryType,
          currentPrice: result.currentPrice,
          regularPrice: result.regularPrice
        }
      });

      this.store.recordAlert({
        itemId: item.id,
        itemName: result.title || item.name,
        storeName: item.storeName,
        type: evaluation.primaryType,
        currentPrice: result.currentPrice,
        regularPrice: result.regularPrice,
        savingsDollars: evaluation.savingsDollars,
        savingsPercent: evaluation.savingsPercent,
        reasons: evaluation.reasons,
        delivery: emailRecord.delivery,
        to: emailRecord.to,
        outboxId: emailRecord.id
      });
    }

    const updatedItem = this.store.updateItem(item.id, (prev) => {
      const next = {
        ...prev,
        lastCheckedAt: nowIso,
        lastStatus: result.status,
        lastStatusMessage:
          result.status === 'ok'
            ? result.saleEvidence || 'Price checked successfully'
            : result.message || result.saleEvidence || 'Check did not return a price'
      };

      if (result.status === 'ok') {
        if (result.title && (!prev.name || prev.name === 'Watched Item')) {
          next.name = result.title;
        }
        next.currentPrice = result.currentPrice;
        next.regularPrice = result.regularPrice ?? prev.regularPrice ?? result.currentPrice;
        next.currency = result.currency || prev.currency || 'USD';
        next.isOnSale = Boolean(result.isOnSale);
        next.isClearance = Boolean(result.isClearance);
        next.inStock = result.inStock;
        next.authenticityVerdict = evaluation.authenticity?.verdict || 'GENUINE';
        next.authenticityFlags = evaluation.authenticity?.flags || [];
        if (evaluation.suppressedAsFakeSale && next.authenticityFlags.length > 0) {
          next.lastStatusMessage = `Suppressed suspicious fake-sale alert: ${next.authenticityFlags[0]}`;
        }
        if (result.localStoreLabel) next.localStoreLabel = result.localStoreLabel;
        if (result.currentPrice !== null) {
          next.lowestPrice =
            prev.lowestPrice === null ? result.currentPrice : Math.min(prev.lowestPrice, result.currentPrice);
          const history = Array.isArray(prev.history) ? [...prev.history] : [];
          history.push({
            at: nowIso,
            price: result.currentPrice,
            regularPrice: next.regularPrice,
            isOnSale: next.isOnSale,
            isClearance: next.isClearance
          });
          // Retain 5+ years of daily snapshots (2,000 points)
          next.history = history.slice(-2000);
        }
      }

      if (evaluation.shouldAlert) {
        next.lastAlertAt = nowIso;
        next.lastAlertPrice = result.currentPrice;
        next.lastAlertType = evaluation.primaryType;
      }

      return next;
    });

    return {
      item: updatedItem,
      result,
      evaluation,
      emailRecord
    };
  }

  async checkAll() {
    const items = this.store.listItems();
    const outcomes = [];
    for (const item of items) {
      const outcome = await this.checkOne(item.id);
      outcomes.push(outcome);
    }
    return outcomes;
  }

  /**
   * Helper for Demo items: simulate a sale or clearance price drop and immediately check/alert.
   */
  async simulateDemoDrop(itemId, { mode = 'clearance', newPrice = null } = {}) {
    const item = this.store.getItem(itemId);
    if (!item || item.adapter !== 'demo') {
      throw new Error('Simulation is only available for demo items.');
    }

    const baseRegular = item.demoState?.regularPrice || item.regularPrice || 129.99;
    const baseCurrent = item.demoState?.currentPrice || item.currentPrice || baseRegular;
    const calculatedPrice =
      newPrice !== null && newPrice !== undefined
        ? Number(newPrice)
        : mode === 'clearance'
          ? Math.round(baseRegular * 0.45 * 100) / 100
          : Math.round(Math.min(baseCurrent, baseRegular) * 0.78 * 100) / 100;

    this.store.updateItem(item.id, (prev) => ({
      ...prev,
      demoState: {
        ...(prev.demoState || {}),
        regularPrice: baseRegular,
        currentPrice: calculatedPrice,
        isOnSale: true,
        isClearance: mode === 'clearance'
      }
    }));

    return this.checkOne(item.id);
  }
}
