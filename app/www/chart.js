/**
 * PDRChart — Interactive 5-Year Price History Graph & CSV Importer
 * Zero external dependencies; works offline in Android WebView & desktop Chrome.
 */
(function (root) {
  function median(nums) {
    const arr = nums.filter((n) => typeof n === 'number' && Number.isFinite(n)).sort((a, b) => a - b);
    if (!arr.length) return null;
    const mid = Math.floor(arr.length / 2);
    return arr.length % 2 === 0 ? (arr[mid - 1] + arr[mid]) / 2 : arr[mid];
  }

  function cutoffDate(range, nowMs) {
    const day = 86400_000;
    switch (range) {
      case '3M': return nowMs - 92 * day;
      case '1Y': return nowMs - 365 * day;
      case '3Y': return nowMs - 3 * 365 * day;
      case '5Y': return nowMs - 5 * 365 * day;
      default: return 0;
    }
  }

  function normalizeHistory(history = []) {
    return (Array.isArray(history) ? history : [])
      .map((h) => {
        const ts = Date.parse(h.at || h.date || '');
        const price = Number(h.price);
        if (!Number.isFinite(ts) || !Number.isFinite(price) || price < 0) return null;
        return {
          ts,
          at: new Date(ts).toISOString(),
          price: Math.round(price * 100) / 100,
          regularPrice: h.regularPrice ? Math.round(Number(h.regularPrice) * 100) / 100 : null,
          isOnSale: Boolean(h.isOnSale),
          isClearance: Boolean(h.isClearance),
          estimated: Boolean(h.estimated),
          note: h.note || ''
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.ts - b.ts);
  }

  function filterByRange(history, range = '5Y', nowMs = Date.now()) {
    const sorted = normalizeHistory(history);
    if (range === 'All' || !sorted.length) return sorted;
    const cut = cutoffDate(range, nowMs);
    const inWindow = sorted.filter((p) => p.ts >= cut && p.ts <= nowMs);
    const before = sorted.filter((p) => p.ts < cut);
    if (before.length > 0 && (!inWindow.length || inWindow[0].ts > cut)) {
      const carry = before[before.length - 1];
      return [
        {
          ...carry,
          ts: cut,
          at: new Date(cut).toISOString(),
          isBoundaryCarry: true
        },
        ...inWindow
      ];
    }
    return inWindow;
  }

  /**
   * Build horizontal-then-vertical step coordinates for retail price history
   * (prices stay flat at regular price until a sale or price change occurs).
   */
  function buildStepPoints(points, windowEndTs = null) {
    if (!points.length) return [];
    const out = [{ ts: points[0].ts, price: points[0].price }];
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const cur = points[i];
      if (cur.price !== prev.price) {
        out.push({ ts: cur.ts, price: prev.price });
      }
      out.push({ ts: cur.ts, price: cur.price });
    }
    const last = points[points.length - 1];
    if (windowEndTs && windowEndTs > last.ts) {
      out.push({ ts: windowEndTs, price: last.price });
    }
    return out;
  }

  function computeStats(points, targetPrice = null) {
    if (!points.length) {
      return { count: 0, low: null, high: null, median: null, latest: null, avgDropDays: null, buySignal: 'NO_DATA' };
    }
    let lowPt = points[0];
    let highPt = points[0];
    for (const p of points) {
      if (p.price < lowPt.price) lowPt = p;
      if (p.price > highPt.price) highPt = p;
    }
    const med = median(points.map((p) => p.price));
    const latest = points[points.length - 1];

    // Estimate average days between genuine sale dips (>= 12% below median)
    const dipThreshold = med ? med * 0.88 : null;
    const dipTimestamps = [];
    let inDip = false;
    for (const p of points) {
      const isDip = dipThreshold !== null && p.price <= dipThreshold;
      if (isDip && !inDip) {
        dipTimestamps.push(p.ts);
        inDip = true;
      } else if (!isDip) {
        inDip = false;
      }
    }
    let avgDropDays = null;
    if (dipTimestamps.length >= 2) {
      let totalGap = 0;
      for (let i = 1; i < dipTimestamps.length; i++) {
        totalGap += (dipTimestamps[i] - dipTimestamps[i - 1]) / 86400_000;
      }
      avgDropDays = Math.round(totalGap / (dipTimestamps.length - 1));
    }

    let buySignal = 'FAIR';
    if (targetPrice !== null && latest.price <= targetPrice) buySignal = 'TARGET_HIT';
    else if (med && latest.price <= lowPt.price * 1.05 && latest.price < med * 0.92) buySignal = 'NEAR_5Y_LOW';
    else if (med && latest.price <= med * 0.88) buySignal = 'GOOD_SALE';
    else if (med && latest.price >= med * 1.08) buySignal = 'OVERPRICED_WAIT';
    else if (avgDropDays && avgDropDays <= 180) buySignal = 'WAIT_FOR_DROP';

    return {
      count: points.length,
      low: lowPt.price,
      lowDate: lowPt.at.slice(0, 10),
      high: highPt.price,
      highDate: highPt.at.slice(0, 10),
      median: Math.round(med * 100) / 100,
      latest: latest.price,
      latestDate: latest.at.slice(0, 10),
      dipCount: dipTimestamps.length,
      avgDropDays,
      buySignal,
      hasEstimated: points.some((p) => p.estimated)
    };
  }

  /**
   * Parse pasted CSV or tab-separated history (e.g., CamelCamelCamel / Keepa / manual spreadsheet):
   * Accepts lines like: `2024-11-29, 159.99` or `2024-11-29, $159.99, sale`
   */
  function parseHistoryCsv(rawText) {
    const lines = String(rawText || '').split(/\r?\n/);
    const points = [];
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || /^date\b/i.test(line)) continue;
      const parts = line.split(/[,\t;]+/).map((s) => s.trim());
      if (parts.length < 2) continue;
      const ts = Date.parse(parts[0]);
      const priceMatch = parts[1].replace(/,/g, '').match(/(\d+(?:\.\d{1,2})?)/);
      if (!Number.isFinite(ts) || !priceMatch) continue;
      const price = Math.round(Number(priceMatch[1]) * 100) / 100;
      const note = parts.slice(2).join(' ');
      points.push({
        at: new Date(ts).toISOString(),
        price,
        isOnSale: /sale|deal|drop|promo/i.test(note),
        isClearance: /clearance|closeout/i.test(note),
        estimated: false,
        note
      });
    }
    return normalizeHistory(points);
  }

  function formatShortDate(ts, spanDays) {
    const d = new Date(ts);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    if (spanDays > 500) return `${months[d.getUTCMonth()]} '${String(d.getUTCFullYear()).slice(-2)}`;
    return `${months[d.getUTCMonth()]} ${d.getUTCDate()}`;
  }

  /**
   * Render interactive 5-year SVG step chart + sale event summary into containerEl.
   */
  function renderChart(containerEl, { history = [], targetPrice = null, range = '5Y', currency = 'CAD', nowMs = Date.now() } = {}) {
    const points = filterByRange(history, range, nowMs);
    const stats = computeStats(points, targetPrice);

    if (!points.length) {
      containerEl.innerHTML = `<div class="chart-empty">
        No price points recorded in this ${range} window yet. Try <strong>All</strong>, or tap <strong>+ Log Shelf / Flyer Price</strong> below.
      </div>`;
      return stats;
    }

    const W = 680;
    const H = 260;
    const padL = 56;
    const padR = 16;
    const padT = 18;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const minTs = range === 'All' ? points[0].ts : Math.min(cutoffDate(range, nowMs), points[0].ts);
    const maxTs = range === 'All' ? Math.max(points[points.length - 1].ts, points[0].ts + 86400_000) : nowMs;
    const tsSpan = Math.max(maxTs - minTs, 86400_000);
    const spanDays = tsSpan / 86400_000;

    const allPrices = points.map((p) => p.price);
    if (targetPrice !== null && Number.isFinite(targetPrice)) allPrices.push(targetPrice);
    const rawMin = Math.min(...allPrices);
    const rawMax = Math.max(...allPrices);
    const margin = Math.max((rawMax - rawMin) * 0.14, 1);
    const yMin = Math.max(0, rawMin - margin);
    const yMax = rawMax + margin;
    const ySpan = Math.max(yMax - yMin, 1);

    const xOf = (ts) => padL + ((ts - minTs) / tsSpan) * plotW;
    const yOf = (val) => padT + plotH - ((val - yMin) / ySpan) * plotH;

    const stepPts = buildStepPoints(points, maxTs);
    const lineCoords = stepPts.map((p) => `${xOf(p.ts).toFixed(1)},${yOf(p.price).toFixed(1)}`).join(' ');
    const areaCoords = `${xOf(stepPts[0].ts).toFixed(1)},${(padT + plotH).toFixed(1)} ${lineCoords} ${xOf(stepPts[stepPts.length - 1].ts).toFixed(1)},${(padT + plotH).toFixed(1)}`;

    // Grid lines (4 Y ticks)
    const yGrid = [];
    for (let i = 0; i <= 4; i++) {
      const val = yMin + (ySpan * i) / 4;
      const y = yOf(val);
      yGrid.push(`
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#1e293b" stroke-width="1" />
        <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#94a3b8" font-size="11">$${val.toFixed(val < 10 ? 2 : 0)}</text>
      `);
    }

    // X ticks (5 evenly spaced dates)
    const xTicks = [];
    for (let i = 0; i <= 4; i++) {
      const ts = minTs + (tsSpan * i) / 4;
      const x = xOf(ts);
      xTicks.push(`<text x="${x.toFixed(1)}" y="${H - 10}" text-anchor="middle" fill="#94a3b8" font-size="11">${formatShortDate(ts, spanDays)}</text>`);
    }

    const regPoints = points.filter((p) => !p.isOnSale && !p.isClearance);
    const regPrice = regPoints.length ? median(regPoints.map((p) => p.price)) : stats.median;
    const medY = regPrice !== null ? yOf(regPrice) : null;
    const lowY = stats.low !== null ? yOf(stats.low) : null;
    const targetY = targetPrice !== null && Number.isFinite(targetPrice) ? yOf(targetPrice) : null;

    const realDots = points.filter((p) => !p.isBoundaryCarry);
    const dots = realDots
      .map((p, idx) => {
        const fill = p.isClearance ? '#ef4444' : p.isOnSale ? '#22c55e' : '#60a5fa';
        const r = p.isClearance || p.isOnSale || idx === realDots.length - 1 ? 4.2 : 2.5;
        return `<circle class="chart-dot" data-idx="${idx}" cx="${xOf(p.ts).toFixed(1)}" cy="${yOf(p.price).toFixed(1)}" r="${r}" fill="${fill}" />`;
      })
      .join('');

    const saleEvents = realDots.filter((p) => p.isOnSale || p.isClearance);
    const saleHtml = saleEvents.length
      ? `<div class="sale-events">
          <div class="small muted" style="margin-bottom:4px;"><strong>Regular Price (~$${(regPrice ?? 0).toFixed(2)}) vs. Recorded Sale Dips (${saleEvents.length}):</strong></div>
          ${saleEvents
            .slice()
            .reverse()
            .slice(0, 6)
            .map((s) => {
              const dur = s.saleDays ? ` &bull; ${s.saleDays}d window` : '';
              return `<div class="sale-event-row"><span>${s.at.slice(0, 10)}${s.note ? ` &mdash; ${s.note}` : ''}${dur}</span><strong style="color:#4ade80;">$${s.price.toFixed(2)}</strong></div>`;
            })
            .join('')}
        </div>`
      : `<div class="sale-events small muted">Staying flat near regular price (~$${(regPrice ?? stats.latest ?? 0).toFixed(2)}) — no sale dips recorded in this ${range} window.</div>`;

    containerEl.innerHTML = `
      <div class="chart-wrap">
        <svg class="chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Price history step chart">
          <defs>
            <linearGradient id="pdrAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#3b82f6" stop-opacity="0.28" />
              <stop offset="100%" stop-color="#3b82f6" stop-opacity="0.02" />
            </linearGradient>
          </defs>
          ${yGrid.join('')}
          ${xTicks.join('')}
          ${medY !== null ? `<line x1="${padL}" y1="${medY.toFixed(1)}" x2="${W - padR}" y2="${medY.toFixed(1)}" stroke="#60a5fa" stroke-dasharray="5,4" stroke-width="1.2" opacity="0.85" />` : ''}
          ${lowY !== null ? `<line x1="${padL}" y1="${lowY.toFixed(1)}" x2="${W - padR}" y2="${lowY.toFixed(1)}" stroke="#22c55e" stroke-dasharray="3,4" stroke-width="1.2" opacity="0.8" />` : ''}
          ${targetY !== null ? `<line x1="${padL}" y1="${targetY.toFixed(1)}" x2="${W - padR}" y2="${targetY.toFixed(1)}" stroke="#f59e0b" stroke-dasharray="6,3" stroke-width="1.5" />` : ''}
          <polygon points="${areaCoords}" fill="url(#pdrAreaGrad)" />
          <polyline fill="none" stroke="#60a5fa" stroke-width="2.4" points="${lineCoords}" />
          ${dots}
          <line id="chartHoverLine" x1="0" y1="${padT}" x2="0" y2="${padT + plotH}" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="2,2" visibility="hidden" />
        </svg>
        <div class="chart-tooltip" id="chartTooltip">Tap or hover the step graph to inspect dates &amp; prices (${currency})</div>
        <div class="chart-legend">
          <span><i class="leg-dot" style="background:#60a5fa"></i>Regular / Step Price</span>
          <span><i class="leg-dot" style="background:#22c55e"></i>Sale Dip</span>
          <span><i class="leg-line" style="border-color:#60a5fa"></i>Regular ($${regPrice?.toFixed(2) ?? '—'})</span>
          <span><i class="leg-line" style="border-color:#22c55e"></i>${range} Low ($${stats.low?.toFixed(2) ?? '—'})</span>
          ${targetPrice !== null ? `<span><i class="leg-line" style="border-color:#f59e0b"></i>Target ($${Number(targetPrice).toFixed(2)})</span>` : ''}
        </div>
        ${saleHtml}
      </div>
    `;

    const svg = containerEl.querySelector('.chart-svg');
    const tooltip = containerEl.querySelector('#chartTooltip');
    const hoverLine = containerEl.querySelector('#chartHoverLine');
    const inspectPts = realDots.length ? realDots : points;

    function showNearest(clientX) {
      const rect = svg.getBoundingClientRect();
      const svgX = ((clientX - rect.left) / rect.width) * W;
      let best = inspectPts[0];
      let bestDist = Infinity;
      for (const p of inspectPts) {
        const dist = Math.abs(xOf(p.ts) - svgX);
        if (dist < bestDist) {
          bestDist = dist;
          best = p;
        }
      }
      const x = xOf(best.ts);
      hoverLine.setAttribute('x1', x.toFixed(1));
      hoverLine.setAttribute('x2', x.toFixed(1));
      hoverLine.setAttribute('visibility', 'visible');
      const vsMed = stats.median ? Math.round(((best.price - stats.median) / stats.median) * 100) : 0;
      const tag = best.isClearance ? ' • CLEARANCE' : best.isOnSale ? ' • SALE' : '';
      const est = best.estimated ? ' (est. reference)' : '';
      tooltip.textContent = `${best.at.slice(0, 10)}: $${best.price.toFixed(2)} ${currency} (${vsMed >= 0 ? '+' : ''}${vsMed}% vs median)${tag}${est}${best.note ? ' — ' + best.note : ''}`;
    }

    svg.addEventListener('mousemove', (e) => showNearest(e.clientX));
    svg.addEventListener('touchstart', (e) => {
      if (e.touches[0]) showNearest(e.touches[0].clientX);
    }, { passive: true });
    svg.addEventListener('touchmove', (e) => {
      if (e.touches[0]) showNearest(e.touches[0].clientX);
    }, { passive: true });

    return stats;
  }

  const api = { normalizeHistory, filterByRange, buildStepPoints, computeStats, parseHistoryCsv, renderChart };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PDRChart = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
