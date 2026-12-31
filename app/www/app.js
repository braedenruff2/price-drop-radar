/**
 * Price Drop Radar — Mobile-First Offline + PC-Link App Controller
 * Works standalone in Android WebView (PDRAndroid bridge) AND directly in PC Chrome.
 */
(function () {
  const ITEMS_KEY = 'pdr.items.v1';
  const CHAT_KEY = 'pdr.chat.v1';

  // Starter Canadian watchlist with realistic 5-year reference curve on MoCA 2.5
  // (clearly labeled estimated: true until replaced/extended by real checks or CSV imports)
  const DEFAULT_ITEMS = [
    {
      id: 'moca-screenbeam',
      name: 'ScreenBeam MoCA 2.5 Starter Kit (ECB7250K02 2-Pack)',
      storeName: 'Amazon.ca / RedFlagDeals / PC-Canada',
      keyword: 'screenbeam|moca 2.5|ecb7250|ecb6250|gocoax',
      url: 'https://ca.camelcamelcamel.com/search?sq=ScreenBeam+ECB7250',
      targetPrice: 185.0,
      currentPrice: 219.99,
      regularPrice: 219.99,
      currency: 'CAD',
      isOnSale: false,
      isClearance: false,
      history: [
        { at: '2022-03-15T12:00:00Z', price: 219.99, estimated: true, note: 'Typical street price' },
        { at: '2022-07-12T12:00:00Z', price: 169.99, isOnSale: true, estimated: true, note: 'Prime Day dip' },
        { at: '2022-11-25T12:00:00Z', price: 159.99, isOnSale: true, estimated: true, note: 'Black Friday dip' },
        { at: '2023-03-10T12:00:00Z', price: 214.99, estimated: true, note: 'Regular' },
        { at: '2023-07-11T12:00:00Z', price: 174.99, isOnSale: true, estimated: true, note: 'Prime Day dip' },
        { at: '2023-11-24T12:00:00Z', price: 154.99, isOnSale: true, estimated: true, note: 'Black Friday low' },
        { at: '2024-04-05T12:00:00Z', price: 224.99, estimated: true, note: 'Regular' },
        { at: '2024-07-16T12:00:00Z', price: 179.99, isOnSale: true, estimated: true, note: 'Prime Day dip' },
        { at: '2024-11-29T12:00:00Z', price: 164.99, isOnSale: true, estimated: true, note: 'Black Friday dip' },
        { at: '2025-05-01T12:00:00Z', price: 219.99, estimated: true, note: 'Regular' },
        { at: '2025-10-08T12:00:00Z', price: 184.99, isOnSale: true, estimated: true, note: 'Prime Big Deal Days' },
        { at: '2025-11-28T12:00:00Z', price: 169.99, isOnSale: true, estimated: true, note: 'Black Friday dip' },
        { at: '2026-07-14T12:00:00Z', price: 179.99, isOnSale: true, estimated: true, note: 'Prime Day dip' },
        { at: '2026-12-30T12:00:00Z', price: 219.99, estimated: true, note: 'Current baseline' }
      ]
    },
    {
      id: 'pc-baby-wipes',
      name: "President's Choice (PC) Baby Wet Wipes (300-ct / 1,200-ct)",
      storeName: 'No Frills / Atlantic Superstore / Flipp',
      keyword: "pc wipes|baby wipes|president's choice wipes",
      url: '',
      targetPrice: 5.0,
      currentPrice: 7.49,
      regularPrice: 7.49,
      currency: 'CAD',
      isOnSale: false,
      isClearance: false,
      history: [
        { at: '2023-06-01T12:00:00Z', price: 6.99, estimated: true, note: '300-ct regular' },
        { at: '2024-02-15T12:00:00Z', price: 5.0, isOnSale: true, saleDays: 7, estimated: true, note: 'No Frills flyer sale' },
        { at: '2024-09-10T12:00:00Z', price: 7.49, estimated: true, note: '300-ct regular' },
        { at: '2025-04-20T12:00:00Z', price: 5.0, isOnSale: true, saleDays: 7, estimated: true, note: 'No Frills flyer sale' },
        { at: '2026-03-10T12:00:00Z', price: 5.0, isOnSale: true, saleDays: 7, estimated: true, note: 'No Frills flyer sale' },
        { at: '2026-12-30T12:00:00Z', price: 7.49, estimated: true, note: 'Current regular' }
      ]
    },
    {
      id: 'pc-diapers',
      name: 'Diapers (PC / Atlantic Superstore / No Frills / Flyers)',
      storeName: 'Atlantic Superstore / No Frills / Shoppers',
      keyword: 'diapers|huggies|pampers|sleepovers',
      url: '',
      targetPrice: 15.0,
      currentPrice: 19.99,
      regularPrice: 19.99,
      currency: 'CAD',
      isOnSale: false,
      isClearance: false,
      history: [
        { at: '2025-01-15T12:00:00Z', price: 19.99, estimated: true, note: 'Baseline pack' },
        { at: '2026-12-30T12:00:00Z', price: 19.99, estimated: true, note: 'Baseline pack' }
      ]
    },
    {
      id: 'staple-bananas',
      name: 'Bananas (Cooking Staple — /lb)',
      storeName: 'Weekly Flyers (Flipp)',
      keyword: 'bananas',
      url: '',
      targetPrice: 0.69,
      currentPrice: 0.79,
      regularPrice: 0.79,
      currency: 'CAD',
      isOnSale: false,
      isClearance: false,
      history: [
        { at: '2024-01-15T12:00:00Z', price: 0.79, estimated: true },
        { at: '2025-01-15T12:00:00Z', price: 0.69, isOnSale: true, estimated: true },
        { at: '2026-12-30T12:00:00Z', price: 0.79, estimated: true }
      ]
    },
    {
      id: 'staple-chicken',
      name: 'Chicken — Breasts / Thighs / Whole (/lb)',
      storeName: 'Weekly Flyers (Flipp)',
      keyword: 'chicken breast|chicken thighs|whole chicken',
      url: '',
      targetPrice: 4.99,
      currentPrice: 6.99,
      regularPrice: 6.99,
      currency: 'CAD',
      isOnSale: false,
      isClearance: false,
      history: [
        { at: '2024-06-01T12:00:00Z', price: 6.99, estimated: true },
        { at: '2025-03-10T12:00:00Z', price: 4.77, isOnSale: true, estimated: true, note: 'Flyer deal' },
        { at: '2026-12-30T12:00:00Z', price: 6.99, estimated: true }
      ]
    },
    {
      id: 'staple-steak',
      name: 'Beef Steak — Striploin / Ribeye / Sirloin (/lb)',
      storeName: 'Weekly Flyers (Flipp)',
      keyword: 'beef steak|ribeye|striploin|sirloin steak',
      url: '',
      targetPrice: 9.99,
      currentPrice: 14.99,
      regularPrice: 14.99,
      currency: 'CAD',
      isOnSale: false,
      isClearance: false,
      history: [
        { at: '2024-07-01T12:00:00Z', price: 14.99, estimated: true },
        { at: '2025-05-15T12:00:00Z', price: 9.88, isOnSale: true, estimated: true, note: 'BBQ flyer sale' },
        { at: '2026-12-30T12:00:00Z', price: 14.99, estimated: true }
      ]
    }
  ];

  const BUILTIN_STORES = [
    { name: 'RedFlagDeals Hot Deals RSS (Canada)', category: 'Community Deals', canDetermineSale: true, summary: 'Public RSS feed for Canadian deals, MoCA adapters, PC Optimum promos, and grocery roundups.', alternative: 'Runs headlessly automatically.' },
    { name: 'Shopify Stores & Schema.org Retailers', category: 'Online / Specialty', canDetermineSale: true, summary: 'Structured JSON/Schema.org pricing with compare-at sale detection and anti-scam guard.', alternative: 'Paste URL directly.' },
    { name: 'PC Digital Games (CheapShark API)', category: 'Digital', canDetermineSale: true, summary: 'Free zero-key public API with live regular vs. sale prices.', alternative: 'Works out of the box.' },
    { name: 'Loblaw / PC Banners (Atlantic Superstore, No Frills, Loblaws, Shoppers)', category: 'Canadian Grocery', canDetermineSale: false, summary: 'No public API; PC Express prices load via store session cookies, 30–50% pink/yellow clearance stickers are POS-only, and automated Node checks cannot drive Chrome directly.', alternative: 'Check weekly flyers interactively in Chrome (Flipp / PC Express) + PC Optimum app.' },
    { name: 'Sobeys / FreshCo / Foodland', category: 'Canadian Grocery', canDetermineSale: false, summary: 'No public pricing API; in-store meat/produce markdowns are never published online.', alternative: 'Flipp weekly flyers + Scene+ app.' },
    { name: 'Costco (Warehouse & Costco.ca)', category: 'Warehouse Club', canDetermineSale: false, summary: 'Warehouse .97 clearance and * closeouts never appear online; Costco.com includes delivery markups.', alternative: 'Costco app Warehouse tab + RedFlagDeals.' },
    { name: 'Walmart / Target / Home Depot / Lowe\'s', category: 'Big-Box Hybrid', canDetermineSale: false, summary: 'Aggressive PerimeterX/Akamai bot walls + local aisle yellow/red clearance stickers are POS-only.', alternative: 'Official store app barcode scanner + RedFlagDeals/Flipp.' },
    { name: 'Amazon.ca (direct scraping)', category: 'Marketplace', canDetermineSale: false, summary: 'CAPTCHAs + PA-API affiliate gating; CamelCamelCamel also blocks automated fetches with Cloudflare Turnstile (403).', alternative: 'Open ca.camelcamelcamel.com interactively in Chrome + import 5-year CSV here.' },
    { name: 'Winners / Marshalls / HomeSense / TJ Maxx / Ross', category: 'Off-Price', canDetermineSale: false, summary: 'Unique store-by-store physical inventory with sticker-only red/yellow clearance.', alternative: 'In-store visits only.' },
    { name: 'Aldi / Trader Joe\'s / Dollar Tree / Local Thrift', category: 'Discount / Specialty', canDetermineSale: false, summary: 'No live SKU-level local store pricing or clearance feeds.', alternative: 'Flipp weekly circulars or in-store.' }
  ];

  const state = {
    screen: 'watchlist',
    items: loadItems(),
    chat: loadChat(),
    selectedGraphId: null,
    graphRange: '5Y',
    storeFilter: 'all',
    pcOnline: false,
    pcInfo: null,
    stores: BUILTIN_STORES
  };

  function esc(s = '') {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function loadItems() {
    try {
      const raw = localStorage.getItem(ITEMS_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (Array.isArray(parsed) && parsed.length) return parsed;
    } catch {}
    saveItems(DEFAULT_ITEMS);
    return structuredClone(DEFAULT_ITEMS);
  }

  function saveItems(items) {
    try { localStorage.setItem(ITEMS_KEY, JSON.stringify(items)); } catch {}
  }

  function loadChat() {
    try {
      const raw = localStorage.getItem(CHAT_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveChat(chat) {
    try { localStorage.setItem(CHAT_KEY, JSON.stringify(chat.slice(-40))); } catch {}
  }

  // ---- Transport: Android PDRAndroid pinned-HTTPS PcLink OR direct same-origin PC server ----
  function isAndroidApp() {
    return Boolean(window.PDRAndroid && typeof window.PDRAndroid.isApp === 'function' && window.PDRAndroid.isApp());
  }

  function isServedByPc() {
    return !isAndroidApp() && (location.protocol === 'http:' || location.protocol === 'https:') && location.hostname !== 'appassets.androidplatform.net';
  }

  async function pcRequest(method, path, body = null) {
    if (isAndroidApp()) {
      return new Promise((resolve, reject) => {
        const cbId = 'cb_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
        window[cbId] = (ok, payload) => {
          delete window[cbId];
          if (!ok) return reject(new Error(payload || 'PC link request failed'));
          try { resolve(JSON.parse(payload)); } catch { resolve({ text: payload }); }
        };
        if (method === 'GET') window.PDRAndroid.pcGet(path, cbId);
        else window.PDRAndroid.pcPost(path, JSON.stringify(body || {}), cbId);
      });
    }

    if (isServedByPc()) {
      const res = await fetch(path, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : {},
        body: body ? JSON.stringify(body) : undefined
      });
      const text = await res.text();
      let json = {};
      try { json = JSON.parse(text); } catch { json = { error: text }; }
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      return json;
    }

    throw new Error('Open from your PC or pair this phone in Settings > PC Link.');
  }

  async function checkPcHealth(showError = false) {
    const badge = document.getElementById('pcStatusBadge');
    try {
      const info = await pcRequest('GET', '/v1/ping');
      state.pcOnline = true;
      state.pcInfo = info;
      const aiLabel = info.claude && info.gemini ? 'Claude+Gemini' : info.claude ? 'Claude' : info.gemini ? 'Gemini' : 'Online';
      badge.className = 'badge b-green';
      badge.textContent = `PC: ${aiLabel}`;
      document.getElementById('dockSyncHint').textContent = `PC linked (${info.hostName || 'ready'})`;
      return true;
    } catch (err) {
      state.pcOnline = false;
      badge.className = 'badge b-gray';
      badge.textContent = 'PC: offline';
      document.getElementById('dockSyncHint').textContent = showError && err?.message ? `PC offline: ${err.message}` : 'Offline mode (saved locally)';
      return false;
    }
  }

  async function syncWithPc(silent = false) {
    const btn = document.getElementById('syncNowBtn');
    if (!silent) {
      btn.disabled = true;
      btn.textContent = 'Syncing...';
      document.getElementById('dockSyncHint').textContent = 'Checking PC Link...';
    }
    try {
      const online = await checkPcHealth(!silent);
      if (!online) return;
      // Push unsynced autopilot notes to PC (which writes Drive Wellness (private)/price-drop-radar/autopilot-notes.md)
      const unsynced = window.PDRNotes.unsynced();
      const noteRes = await pcRequest('POST', '/v1/notes', { notes: unsynced });
      if (unsynced.length) window.PDRNotes.markSynced(unsynced.map((n) => n.id));
      if (Array.isArray(noteRes.replies)) window.PDRNotes.mergeReplies(noteRes.replies);
      redrawNotesBadge();

      // Sync watchlist + 5-year history bidirectionally (merge by id, newest history union)
      const syncRes = await pcRequest('POST', '/v1/sync', { items: state.items });
      if (Array.isArray(syncRes.items) && syncRes.items.length) {
        state.items = syncRes.items;
        saveItems(state.items);
        renderWatchlist();
        renderGraphs();
      }
      if (Array.isArray(syncRes.stores) && syncRes.stores.length) {
        state.stores = syncRes.stores;
        renderStores();
      }
    } catch (err) {
      if (!silent) document.getElementById('dockSyncHint').textContent = `Sync err: ${err.message}`;
    } finally {
      if (!silent) {
        btn.disabled = false;
        btn.textContent = 'Sync';
      }
    }
  }

  // ---- Screen Navigation ----
  function showScreen(name) {
    state.screen = name;
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === `screen-${name}`));
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.screen === name));
    if (name === 'graphs') renderGraphs();
    if (name === 'stores') renderStores();
    if (name === 'settings') renderSettings();
    if (name === 'chat') renderChat();
  }

  document.querySelectorAll('.nav-btn').forEach((b) => {
    b.addEventListener('click', () => showScreen(b.dataset.screen));
  });

  // ---- Watchlist Rendering ----
  function renderWatchlist() {
    const el = document.getElementById('watchlistCards');
    if (!state.items.length) {
      el.innerHTML = '<div class="card muted">No items watched yet. Add one above or ask Claude/Gemini in Ask AI!</div>';
      return;
    }

    el.innerHTML = state.items
      .map((item) => {
        const stats = window.PDRChart.computeStats(window.PDRChart.normalizeHistory(item.history), item.targetPrice);
        const nowStr = item.currentPrice !== null && item.currentPrice !== undefined ? `$${Number(item.currentPrice).toFixed(2)}` : '—';
        const wasStr =
          item.regularPrice && item.currentPrice !== null && item.regularPrice > item.currentPrice
            ? `<span class="price-was">$${Number(item.regularPrice).toFixed(2)}</span>`
            : '';

        let statusTag = '<span class="badge b-blue">Watching</span>';
        if (item.authenticityVerdict === 'FAKE_MSRP_ANCHOR') statusTag = '<span class="badge b-red">FAKE MSRP</span>';
        else if (item.isClearance) statusTag = '<span class="badge b-red">CLEARANCE</span>';
        else if (item.isOnSale) statusTag = '<span class="badge b-green">ON SALE</span>';
        else if (stats.buySignal === 'TARGET_HIT') statusTag = '<span class="badge b-green">TARGET HIT</span>';

        const lowLine =
          stats.low !== null
            ? `5Y Low: <strong>$${stats.low.toFixed(2)}</strong> (${stats.lowDate}) &bull; Median: $${stats.median?.toFixed(2)}`
            : 'No history yet';

        return `<div class="item-card">
          <div class="row-between">
            <div>
              <div class="row-wrap">
                <strong>${esc(item.name)}</strong>
                ${statusTag}
              </div>
              <div class="small muted">${esc(item.storeName || 'Any store')} &bull; Target: ${item.targetPrice != null ? `$${Number(item.targetPrice).toFixed(2)}` : 'Any real drop'}</div>
              <div class="small muted" style="margin-top:3px;">${lowLine}</div>
              ${item.lastStatusMessage ? `<div class="small" style="margin-top:4px;color:#cbd5e1;">${esc(item.lastStatusMessage)}</div>` : ''}
            </div>
            <div style="text-align:right;">
              <div class="price-big">${nowStr}${wasStr}</div>
              <div class="small muted">${stats.count} pts</div>
            </div>
          </div>
          <div class="row-between" style="margin-top:10px;padding-top:8px;border-top:1px solid var(--border);">
            <div class="row-wrap">
              <button class="btn btn-secondary btn-sm" data-open-graph="${esc(item.id)}" type="button">5Y Graph</button>
              <button class="btn btn-secondary btn-sm" data-log-price="${esc(item.id)}" type="button">+ Log Price</button>
            </div>
            <button class="btn btn-secondary btn-sm" data-del-item="${esc(item.id)}" type="button">Remove</button>
          </div>
        </div>`;
      })
      .join('');

    el.querySelectorAll('[data-open-graph]').forEach((b) =>
      b.addEventListener('click', () => {
        state.selectedGraphId = b.dataset.openGraph;
        showScreen('graphs');
      })
    );
    el.querySelectorAll('[data-log-price]').forEach((b) =>
      b.addEventListener('click', () => openHistoryModal(b.dataset.logPrice))
    );
    el.querySelectorAll('[data-del-item]').forEach((b) =>
      b.addEventListener('click', () => {
        state.items = state.items.filter((i) => i.id !== b.dataset.delItem);
        saveItems(state.items);
        renderWatchlist();
        syncWithPc(true);
      })
    );
  }

  document.getElementById('addWatchForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = document.getElementById('wName').value.trim();
    if (!name) return;
    const curVal = document.getElementById('wCurrent').value;
    const tgtVal = document.getElementById('wTarget').value;
    const currentPrice = curVal !== '' ? Number(curVal) : null;
    const item = {
      id: 'it_' + Date.now().toString(36),
      name,
      storeName: document.getElementById('wStore').value.trim() || 'RedFlagDeals / Flyers',
      keyword: document.getElementById('wKeywords').value.trim() || name.toLowerCase(),
      url: document.getElementById('wUrl').value.trim(),
      targetPrice: tgtVal !== '' ? Number(tgtVal) : null,
      currentPrice,
      regularPrice: currentPrice,
      currency: 'CAD',
      isOnSale: false,
      isClearance: false,
      history: currentPrice !== null ? [{ at: new Date().toISOString(), price: currentPrice, note: 'Initial price' }] : []
    };
    state.items.unshift(item);
    saveItems(state.items);
    e.target.reset();
    document.getElementById('addWatchMsg').textContent = 'Added!';
    renderWatchlist();
    syncWithPc(true);
  });

  document.getElementById('checkAllPcBtn').addEventListener('click', async () => {
    const btn = document.getElementById('checkAllPcBtn');
    btn.disabled = true;
    btn.textContent = 'Checking on PC...';
    try {
      await pcRequest('POST', '/v1/check-all', {});
      await syncWithPc(false);
    } catch (err) {
      document.getElementById('addWatchMsg').textContent = err.message;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Run PC Check';
    }
  });

  // ---- 5-Year Graphs ----
  function renderGraphs() {
    const sel = document.getElementById('graphItemSelect');
    if (!state.items.length) {
      sel.innerHTML = '';
      document.getElementById('graphCanvas').innerHTML = '<div class="chart-empty">Add an item to your watchlist first.</div>';
      return;
    }
    if (!state.selectedGraphId || !state.items.some((i) => i.id === state.selectedGraphId)) {
      state.selectedGraphId = state.items[0].id;
    }
    sel.innerHTML = state.items
      .map((i) => `<option value="${esc(i.id)}" ${i.id === state.selectedGraphId ? 'selected' : ''}>${esc(i.name)}</option>`)
      .join('');

    const item = state.items.find((i) => i.id === state.selectedGraphId);
    const stats = window.PDRChart.renderChart(document.getElementById('graphCanvas'), {
      history: item.history || [],
      targetPrice: item.targetPrice,
      range: state.graphRange,
      currency: item.currency || 'CAD'
    });

    const banner = document.getElementById('graphBuyBanner');
    const signalMap = {
      TARGET_HIT: ['hint-ok', `Buy signal: Current price ($${stats.latest?.toFixed(2)}) hit your target!`],
      NEAR_5Y_LOW: ['hint-ok', `Near ${state.graphRange} low ($${stats.low?.toFixed(2)} on ${stats.lowDate}) — strong real discount.`],
      GOOD_SALE: ['hint-ok', `Below ${state.graphRange} median ($${stats.median?.toFixed(2)}) — genuine sale.`],
      WAIT_FOR_DROP: ['hint-info', `Currently near typical street price ($${stats.median?.toFixed(2)}). Historically drops about every ~${stats.avgDropDays} days — worth waiting if not urgent.`],
      OVERPRICED_WAIT: ['hint-warn', `Above ${state.graphRange} median ($${stats.median?.toFixed(2)}) — wait for a dip.`]
    };
    const sig = signalMap[stats.buySignal];
    if (sig) {
      banner.className = `hint ${sig[0]}`;
      banner.textContent = sig[1] + (stats.hasEstimated ? ' (Includes estimated reference points — import CSV or let daily checks replace with live data.)' : '');
      banner.classList.remove('hidden');
    } else {
      banner.classList.add('hidden');
    }

    document.getElementById('graphStats').innerHTML = `
      <div class="mini-stat"><div class="k">${esc(state.graphRange)} Low</div><div class="v" style="color:#4ade80;">${stats.low != null ? `$${stats.low.toFixed(2)}` : '—'}</div><div class="small muted">${esc(stats.lowDate || '')}</div></div>
      <div class="mini-stat"><div class="k">${esc(state.graphRange)} Median (Real Street)</div><div class="v">${stats.median != null ? `$${stats.median.toFixed(2)}` : '—'}</div><div class="small muted">${stats.count} points</div></div>
      <div class="mini-stat"><div class="k">${esc(state.graphRange)} High</div><div class="v" style="color:#f87171;">${stats.high != null ? `$${stats.high.toFixed(2)}` : '—'}</div><div class="small muted">${esc(stats.highDate || '')}</div></div>
      <div class="mini-stat"><div class="k">Sale Cadence</div><div class="v">${stats.avgDropDays ? `~${stats.avgDropDays}d` : 'Learning'}</div><div class="small muted">${stats.dipCount || 0} dips seen</div></div>
    `;
  }

  document.getElementById('graphItemSelect').addEventListener('change', (e) => {
    state.selectedGraphId = e.target.value;
    renderGraphs();
  });

  document.querySelectorAll('#rangePicker .chip').forEach((c) => {
    c.addEventListener('click', () => {
      document.querySelectorAll('#rangePicker .chip').forEach((x) => x.classList.remove('active'));
      c.classList.add('active');
      state.graphRange = c.dataset.range;
      renderGraphs();
    });
  });

  // ---- Log Price / CSV Import Modal ----
  let historyTargetId = null;
  function openHistoryModal(itemId) {
    historyTargetId = itemId || state.selectedGraphId || state.items[0]?.id;
    const item = state.items.find((i) => i.id === historyTargetId);
    if (!item) return;
    document.getElementById('historyModalTitle').textContent = `History: ${item.name}`;
    document.getElementById('lpDate').value = new Date().toISOString().slice(0, 10);
    document.getElementById('lpPrice').value = item.currentPrice ?? '';
    document.getElementById('lpDays').value = '';
    document.getElementById('csvImportMsg').textContent = '';
    document.getElementById('historyModal').classList.remove('hidden');
  }

  document.getElementById('openLogPriceBtn').addEventListener('click', () => openHistoryModal());
  document.getElementById('openImportCsvBtn').addEventListener('click', () => openHistoryModal());
  document.getElementById('closeHistoryBtn').addEventListener('click', () =>
    document.getElementById('historyModal').classList.add('hidden')
  );

  document.getElementById('logPriceForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const item = state.items.find((i) => i.id === historyTargetId);
    if (!item) return;
    const price = Number(document.getElementById('lpPrice').value);
    const dateStr = document.getElementById('lpDate').value;
    const note = document.getElementById('lpNote').value.trim();
    const daysVal = Number(document.getElementById('lpDays').value);
    item.history = Array.isArray(item.history) ? item.history : [];
    item.history.push({
      at: new Date(`${dateStr}T12:00:00Z`).toISOString(),
      price,
      isOnSale: /sale|flyer|deal/i.test(note) || (Number.isFinite(daysVal) && daysVal > 0),
      isClearance: /clearance|closeout/i.test(note),
      ...(Number.isFinite(daysVal) && daysVal > 0 ? { saleDays: Math.round(daysVal) } : {}),
      estimated: false,
      note
    });
    item.currentPrice = price;
    saveItems(state.items);
    document.getElementById('historyModal').classList.add('hidden');
    renderWatchlist();
    renderGraphs();
    syncWithPc(true);
  });

  document.getElementById('importCsvForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const item = state.items.find((i) => i.id === historyTargetId);
    if (!item) return;
    const pts = window.PDRChart.parseHistoryCsv(document.getElementById('csvText').value);
    if (!pts.length) {
      document.getElementById('csvImportMsg').textContent = 'No valid YYYY-MM-DD, price rows found.';
      return;
    }
    // Replace estimated reference points once real imported data arrives
    const realExisting = (item.history || []).filter((h) => !h.estimated);
    item.history = window.PDRChart.normalizeHistory([...realExisting, ...pts]).slice(-2000);
    item.currentPrice = item.history[item.history.length - 1].price;
    saveItems(state.items);
    document.getElementById('csvText').value = '';
    document.getElementById('csvImportMsg').textContent = `Imported ${pts.length} real points!`;
    renderWatchlist();
    renderGraphs();
    syncWithPc(true);
  });

  // ---- Direct Claude / Gemini Chat (via PC Link) ----
  function renderChat() {
    const el = document.getElementById('chatLog');
    if (!state.chat.length) {
      el.innerHTML = `<div class="bubble ai">
        <div class="meta">Claude / Gemini via PC Link</div>
        Ask me anything — e.g. describe a tool without knowing a brand, ask whether a sale is a fake MSRP trap, or check how long to wait for a drop.
      </div>`;
      return;
    }
    el.innerHTML = state.chat
      .map((m, idx) => {
        const watchBtn = m.suggestedWatch
          ? `<div style="margin-top:8px;"><button class="btn btn-green btn-sm" data-add-watch="${idx}" type="button">+ Watch &ldquo;${esc(m.suggestedWatch.name)}&rdquo; (Target $${Number(m.suggestedWatch.targetPrice || 0).toFixed(2)})</button></div>`
          : '';
        return `<div class="bubble ${m.role === 'user' ? 'user' : 'ai'}">
          <div class="meta">${esc(m.role === 'user' ? 'You' : m.engine || 'PC AI')} &bull; ${new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
          <div>${esc(m.text)}</div>
          ${watchBtn}
        </div>`;
      })
      .join('');
    el.scrollTop = el.scrollHeight;

    el.querySelectorAll('[data-add-watch]').forEach((b) =>
      b.addEventListener('click', () => {
        const w = state.chat[Number(b.dataset.addWatch)]?.suggestedWatch;
        if (!w) return;
        state.items.unshift({
          id: 'ai_' + Date.now().toString(36),
          name: w.name,
          storeName: w.storeName || 'RedFlagDeals / Flyers',
          keyword: w.keyword || w.name.toLowerCase(),
          url: '',
          targetPrice: w.targetPrice ?? null,
          currentPrice: null,
          regularPrice: null,
          currency: 'CAD',
          isOnSale: false,
          isClearance: false,
          history: []
        });
        saveItems(state.items);
        renderWatchlist();
        b.textContent = 'Added to Watchlist ✓';
        b.disabled = true;
        syncWithPc(true);
      })
    );
  }

  async function sendChatMessage(text) {
    const clean = String(text || '').trim();
    if (!clean) return;
    const engine = document.getElementById('aiEngineSelect').value;
    state.chat.push({ role: 'user', text: clean, at: new Date().toISOString() });
    saveChat(state.chat);
    renderChat();

    const btn = document.getElementById('chatSendBtn');
    btn.disabled = true;
    btn.textContent = 'Thinking on PC...';

    try {
      const start = await pcRequest('POST', '/v1/chat', {
        engine,
        message: clean,
        history: state.chat.slice(-8).map((m) => ({ role: m.role, text: m.text })),
        watchlist: state.items.map((i) => ({ name: i.name, targetPrice: i.targetPrice, currentPrice: i.currentPrice }))
      });

      let replyData = start;
      // Poll async PC job if started asynchronously (exact Wellness /v1/job pattern)
      if (start.job) {
        for (let i = 0; i < 90; i++) {
          await new Promise((r) => setTimeout(r, 1500));
          const poll = await pcRequest('GET', `/v1/job?id=${encodeURIComponent(start.job)}`);
          if (poll.done) {
            if (poll.error) throw new Error(poll.error);
            replyData = poll.result || poll;
            break;
          }
        }
      }

      state.chat.push({
        role: 'ai',
        engine: replyData.engine || engine,
        text: replyData.reply || replyData.text || 'Done.',
        suggestedWatch: replyData.suggestedWatch || null,
        at: new Date().toISOString()
      });
    } catch (err) {
      state.chat.push({
        role: 'ai',
        engine: 'PC Link unavailable',
        text: `Couldn't reach Claude/Gemini on your PC (${err.message}). Pair your PC in Settings > PC Link (works on home Wi-Fi or Tailscale), and make sure Claude Code or Antigravity CLI is signed in.`,
        at: new Date().toISOString()
      });
    } finally {
      saveChat(state.chat);
      renderChat();
      btn.disabled = false;
      btn.textContent = 'Send to PC AI';
    }
  }

  document.getElementById('chatForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = document.getElementById('chatInput');
    const txt = inp.value;
    inp.value = '';
    sendChatMessage(txt);
  });

  document.querySelectorAll('.quick-prompt').forEach((b) =>
    b.addEventListener('click', () => sendChatMessage(b.dataset.prompt))
  );

  document.getElementById('chatClearBtn').addEventListener('click', () => {
    state.chat = [];
    saveChat(state.chat);
    renderChat();
  });

  // ---- Offline Scam Guard ----
  document.getElementById('scamForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const res = window.PDRScamGuard.audit({
      title: document.getElementById('scamTitle').value.trim(),
      claimedRegularPrice: Number(document.getElementById('scamWas').value),
      currentPrice: Number(document.getElementById('scamNow').value)
    });
    const out = document.getElementById('scamOut');
    out.classList.remove('hidden');
    const bad = res.verdict !== 'GENUINE';
    out.innerHTML = `<div class="hint ${bad ? 'hint-warn' : 'hint-ok'}">
      <strong>Verdict: ${esc(res.verdict.replace(/_/g, ' '))}</strong> (Claimed ${res.claimedDiscountPct}% off)
      ${res.flags.length ? `<div class="small" style="margin-top:6px;">${res.flags.map((f) => `&bull; ${esc(f)}`).join('<br/>')}</div>` : '<div class="small" style="margin-top:6px;">No fake-anchor red flags detected against typical Canadian street prices.</div>'}
    </div>`;
  });

  // ---- Stores Matrix ----
  function renderStores() {
    const filtered = state.stores.filter((s) => {
      if (state.storeFilter === 'unsupported') return !s.canDetermineSale;
      if (state.storeFilter === 'supported') return s.canDetermineSale;
      return true;
    });
    document.getElementById('storesList').innerHTML = filtered
      .map(
        (s) => `<div class="item-card">
          <div class="row-between">
            <strong>${esc(s.name)}</strong>
            <span class="badge ${s.canDetermineSale ? 'b-green' : 'b-red'}">${s.canDetermineSale ? 'Supported' : 'Cannot Determine Sale'}</span>
          </div>
          <div class="small muted">${esc(s.category || '')}</div>
          <p class="small" style="margin:6px 0;">${esc(s.summary || '')}</p>
          <div class="small muted"><strong>Best path:</strong> ${esc(s.recommendedAlternative || s.alternative || '')}</div>
        </div>`
      )
      .join('');
  }

  document.querySelectorAll('[data-sf]').forEach((c) => {
    c.addEventListener('click', () => {
      document.querySelectorAll('[data-sf]').forEach((x) => x.classList.remove('active'));
      c.classList.add('active');
      state.storeFilter = c.dataset.sf;
      renderStores();
    });
  });

  // ---- Note for Autopilot Drawer ----
  function redrawNotesBadge() {
    const n = window.PDRNotes.unseenReplyCount();
    const badge = document.getElementById('notesBadge');
    if (n > 0) {
      badge.textContent = `${n} reply`;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }

  function renderNotesList() {
    const notes = window.PDRNotes.load();
    const el = document.getElementById('notesList');
    if (!notes.length) {
      el.innerHTML = '<div class="small muted">No notes yet. Anything you save here gets picked up on the next autopilot run.</div>';
      return;
    }
    el.innerHTML = notes
      .map(
        (n) => `<div class="item-card" data-note-card="${esc(n.id)}">
          <div class="row-between">
            <span class="small muted">${new Date(n.createdAt).toLocaleString()} &bull; ${esc(n.screen)}${n.editedAt ? ' (edited)' : ''}</span>
            <span class="badge ${n.synced ? 'b-green' : 'b-amber'}">${n.synced ? 'Synced to PC/Drive' : 'Waiting for PC sync'}</span>
          </div>
          <div class="note-body" style="margin:6px 0;font-size:13.5px;">${esc(n.text)}</div>
          ${n.reply ? `<div class="hint hint-info small" style="margin-bottom:6px;"><strong>Autopilot reply:</strong> ${esc(n.reply)}</div>` : ''}
          <div class="row-wrap">
            <button class="btn btn-secondary btn-sm" data-edit-note="${esc(n.id)}" type="button">Edit</button>
            <button class="btn btn-secondary btn-sm" data-del-note="${esc(n.id)}" type="button">Delete</button>
          </div>
        </div>`
      )
      .join('');

    el.querySelectorAll('[data-edit-note]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const id = btn.dataset.editNote;
        const card = el.querySelector(`[data-note-card="${id}"]`);
        const cur = window.PDRNotes.load().find((n) => n.id === id);
        if (!card || !cur || card.querySelector('.note-edit-form')) return;
        const bodyEl = card.querySelector('.note-body');
        bodyEl.innerHTML = `<form class="stack note-edit-form">
          <textarea rows="3">${esc(cur.text)}</textarea>
          <div class="row-wrap">
            <button class="btn btn-primary btn-sm" type="submit">Save Edit</button>
            <button class="btn btn-secondary btn-sm" data-cancel-edit type="button">Cancel</button>
          </div>
        </form>`;
        bodyEl.querySelector('[data-cancel-edit]').addEventListener('click', () => renderNotesList());
        bodyEl.querySelector('.note-edit-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const nextText = bodyEl.querySelector('textarea').value;
          if (!window.PDRNotes.update(id, nextText)) return;
          renderNotesList();
          document.getElementById('noteSyncMsg').textContent = 'Edit saved! Syncing to PC...';
          await syncWithPc(true);
          renderNotesList();
          document.getElementById('noteSyncMsg').textContent = state.pcOnline ? 'Updated on PC/Drive ✓' : 'Edit saved locally (will sync when PC is reachable)';
        });
      })
    );

    el.querySelectorAll('[data-del-note]').forEach((btn) =>
      btn.addEventListener('click', () => {
        window.PDRNotes.remove(btn.dataset.delNote);
        renderNotesList();
      })
    );
  }

  document.getElementById('openNotesBtn').addEventListener('click', () => {
    window.PDRNotes.markRepliesSeen();
    redrawNotesBadge();
    renderNotesList();
    document.getElementById('notesModal').classList.remove('hidden');
  });
  document.getElementById('closeNotesBtn').addEventListener('click', () =>
    document.getElementById('notesModal').classList.add('hidden')
  );
  document.getElementById('addNoteForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const inp = document.getElementById('noteInput');
    const added = window.PDRNotes.add(inp.value, state.screen);
    if (!added) return;
    inp.value = '';
    renderNotesList();
    document.getElementById('noteSyncMsg').textContent = 'Saved! Syncing to PC...';
    await syncWithPc(true);
    renderNotesList();
    document.getElementById('noteSyncMsg').textContent = state.pcOnline ? 'Synced to Drive autopilot-notes.md ✓' : 'Saved locally (will sync when PC is reachable)';
  });

  // ---- Settings: Android Self-Updater + PC Link Pairing + Backup ----
  function renderUpdater() {
    const txt = document.getElementById('updateStatusText');
    const allowBtn = document.getElementById('updateAllowBtn');
    const installBtn = document.getElementById('updateInstallBtn');
    if (!isAndroidApp()) {
      txt.textContent = 'Running in browser (PC / web mode). Install dist/PriceDropRadar.apk on Android for automatic phone self-updates.';
      allowBtn.classList.add('hidden');
      installBtn.classList.add('hidden');
      return;
    }
    try {
      const st = JSON.parse(window.PDRAndroid.updateStatus() || '{}');
      txt.textContent = `Installed: ${st.version || '?'} (code ${st.code || 0})${st.ready ? ` • Update ${st.readyName} ready!` : ''}${st.error ? ` • ${st.error}` : ''}`;
      allowBtn.classList.toggle('hidden', Boolean(st.allowed));
      installBtn.classList.toggle('hidden', !st.ready);
    } catch {
      txt.textContent = 'Could not read update status.';
    }
  }
  window.PDRUpdateState = renderUpdater;

  function renderPairedPcs() {
    const el = document.getElementById('pairedPcsList');
    if (!isAndroidApp()) {
      el.innerHTML = `<div class="hint hint-info small">Desktop browser mode: automatically connected to this PC (${esc(location.origin)}).</div>`;
      return;
    }
    try {
      const pcs = JSON.parse(window.PDRAndroid.pcList() || '[]');
      if (!pcs.length) {
        el.innerHTML = '<div class="small muted">No PCs paired yet. Run <code>Set up PC link.bat</code> on your home lab PC, then tap Find my PC or enter its Tailscale IP.</div>';
        return;
      }
      el.innerHTML = pcs
        .map(
          (p, i) => `<div class="item-card row-between">
            <div><strong>${esc(p.name || p.host)}</strong> <span class="small muted">(${esc(p.host)}:${p.port})</span> ${i === 0 ? '<span class="badge b-green">Primary</span>' : ''}</div>
            <button class="btn btn-secondary btn-sm" data-forget-pc="${esc(p.fp)}" type="button">Forget</button>
          </div>`
        )
        .join('');
      el.querySelectorAll('[data-forget-pc]').forEach((b) =>
        b.addEventListener('click', () => {
          window.PDRAndroid.pcForget(b.dataset.forgetPc);
          renderPairedPcs();
          checkPcHealth();
        })
      );
    } catch {
      el.innerHTML = '';
    }
  }

  function renderSettings() {
    renderUpdater();
    renderPairedPcs();
  }

  document.getElementById('updateAllowBtn').addEventListener('click', () => isAndroidApp() && window.PDRAndroid.updateAllow());
  document.getElementById('updateCheckBtn').addEventListener('click', () => isAndroidApp() && window.PDRAndroid.updateCheck());
  document.getElementById('updateInstallBtn').addEventListener('click', () => isAndroidApp() && window.PDRAndroid.updateInstall());

  document.getElementById('findPcBtn').addEventListener('click', () => {
    const msg = document.getElementById('pcPairMsg');
    if (!isAndroidApp()) {
      msg.textContent = 'Already running on PC browser.';
      return;
    }
    msg.textContent = 'Looking for Price Drop Radar PC on home Wi-Fi...';
    window.PDRPcFound = (list) => {
      if (Array.isArray(list) && list.length) {
        document.getElementById('pcHostInput').value = list[0].host;
        msg.textContent = `Found ${list[0].name} at ${list[0].host}`;
      } else {
        msg.textContent = 'No PC found on Wi-Fi. If away from home, type your Tailscale IP (e.g. 100.111.140.83).';
      }
    };
    window.PDRAndroid.pcFind();
  });

  document.getElementById('pairPcForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const msg = document.getElementById('pcPairMsg');
    if (!isAndroidApp()) {
      msg.textContent = 'Pairing is only needed on the Android phone app.';
      return;
    }
    const host = document.getElementById('pcHostInput').value.trim();
    const code = document.getElementById('pcCodeInput').value.trim();
    if (!host || !code) {
      msg.textContent = 'Enter both PC address and pairing code.';
      return;
    }
    msg.textContent = 'Pairing with pinned HTTPS certificate...';
    window.PDRPcPaired = (ok, info) => {
      msg.textContent = ok ? `Paired with ${info}!` : `Pairing failed: ${info}`;
      renderPairedPcs();
      if (ok) syncWithPc(false);
    };
    window.PDRAndroid.pcPair(host, 8790, code);
  });

  document.getElementById('testPcBtn').addEventListener('click', async () => {
    const ok = await checkPcHealth(true);
    document.getElementById('pcPairMsg').textContent = ok
      ? 'PC Link is healthy!'
      : document.getElementById('dockSyncHint').textContent || 'Could not reach PC.';
  });

  document.getElementById('exportBackupBtn').addEventListener('click', () => {
    const payload = JSON.stringify(
      {
        version: 1,
        exportedAt: new Date().toISOString(),
        items: state.items,
        notes: window.PDRNotes.load(),
        chat: state.chat
      },
      null,
      2
    );
    const name = `price-drop-radar-backup-${new Date().toISOString().slice(0, 10)}.json`;
    if (isAndroidApp()) {
      window.PDRAndroid.saveFile(name, payload);
      document.getElementById('backupMsg').textContent = 'Choose where to save your backup...';
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
      a.download = name;
      a.click();
      document.getElementById('backupMsg').textContent = `Downloaded ${name}`;
    }
  });

  document.getElementById('importBackupInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (Array.isArray(data.items)) { state.items = data.items; saveItems(state.items); }
      if (Array.isArray(data.notes)) window.PDRNotes.save(data.notes);
      if (Array.isArray(data.chat)) { state.chat = data.chat; saveChat(state.chat); }
      renderWatchlist();
      renderGraphs();
      redrawNotesBadge();
      document.getElementById('backupMsg').textContent = 'Backup restored!';
    } catch (err) {
      document.getElementById('backupMsg').textContent = `Restore failed: ${err.message}`;
    }
  });

  document.getElementById('syncNowBtn').addEventListener('click', () => syncWithPc(false));

  // Initial render
  renderWatchlist();
  redrawNotesBadge();
  syncWithPc(true);
})();
