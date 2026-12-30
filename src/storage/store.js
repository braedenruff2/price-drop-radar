import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DEFAULT_STATE = {
  settings: {
    alertToEmail: '',
    defaultZipCode: 'B3H 4R2',
    alertCooldownHours: 12
  },
  items: [],
  alerts: []
};

export class StateStore {
  constructor(stateFile) {
    this.stateFile = stateFile;
    this.ensureInitialized();
  }

  ensureInitialized() {
    const dir = path.dirname(this.stateFile);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(this.stateFile)) {
      this.writeState(structuredClone(DEFAULT_STATE));
    }
  }

  readState() {
    try {
      const raw = fs.readFileSync(this.stateFile, 'utf8');
      const parsed = JSON.parse(raw);
      return {
        settings: { ...DEFAULT_STATE.settings, ...(parsed.settings || {}) },
        items: Array.isArray(parsed.items) ? parsed.items : [],
        alerts: Array.isArray(parsed.alerts) ? parsed.alerts : []
      };
    } catch {
      return structuredClone(DEFAULT_STATE);
    }
  }

  writeState(state) {
    const dir = path.dirname(this.stateFile);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpFile = `${this.stateFile}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpFile, this.stateFile);
  }

  getSettings() {
    return this.readState().settings;
  }

  updateSettings(partial) {
    const state = this.readState();
    state.settings = { ...state.settings, ...partial };
    this.writeState(state);
    return state.settings;
  }

  listItems() {
    return this.readState().items;
  }

  getItem(id) {
    return this.readState().items.find((i) => i.id === id) || null;
  }

  addItem(input) {
    const state = this.readState();
    const now = new Date().toISOString();
    const item = {
      id: input.id || crypto.randomUUID().slice(0, 8),
      name: input.name || 'Watched Item',
      adapter: input.adapter || 'auto',
      storeId: input.storeId || 'generic_schema',
      storeName: input.storeName || 'Unknown Store',
      url: input.url || '',
      skuOrUpc: input.skuOrUpc || '',
      keyword: input.keyword || '',
      zipCode: input.zipCode || state.settings.defaultZipCode || '10001',
      targetPrice: input.targetPrice !== undefined && input.targetPrice !== '' && input.targetPrice !== null
        ? Number(input.targetPrice)
        : null,
      minDropPercent: input.minDropPercent !== undefined && input.minDropPercent !== ''
        ? Number(input.minDropPercent)
        : 10,
      notifyOnSale: input.notifyOnSale !== false,
      notifyOnClearance: input.notifyOnClearance !== false,
      alertEmail: input.alertEmail || '',
      createdAt: now,
      lastCheckedAt: null,
      lastStatus: 'pending',
      lastStatusMessage: 'Not checked yet',
      currentPrice: null,
      regularPrice: null,
      lowestPrice: null,
      currency: 'USD',
      isOnSale: false,
      isClearance: false,
      inStock: null,
      localStoreLabel: null,
      lastAlertAt: null,
      lastAlertPrice: null,
      lastAlertType: null,
      history: [],
      demoState: input.demoState || null
    };
    state.items.unshift(item);
    this.writeState(state);
    return item;
  }

  updateItem(id, updater) {
    const state = this.readState();
    const idx = state.items.findIndex((i) => i.id === id);
    if (idx === -1) return null;
    const current = state.items[idx];
    const updated = typeof updater === 'function' ? updater(current) : { ...current, ...updater };
    state.items[idx] = updated;
    this.writeState(state);
    return updated;
  }

  deleteItem(id) {
    const state = this.readState();
    const before = state.items.length;
    state.items = state.items.filter((i) => i.id !== id);
    if (state.items.length === before) return false;
    this.writeState(state);
    return true;
  }

  listAlerts(limit = 50) {
    return this.readState().alerts.slice(0, limit);
  }

  recordAlert(alert) {
    const state = this.readState();
    const entry = {
      id: crypto.randomUUID().slice(0, 8),
      sentAt: new Date().toISOString(),
      ...alert
    };
    state.alerts.unshift(entry);
    if (state.alerts.length > 200) {
      state.alerts = state.alerts.slice(0, 200);
    }
    this.writeState(state);
    return entry;
  }
}
