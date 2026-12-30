/**
 * AI Deal Assistant (Gemini / Claude + Zero-Key Local Fallback)
 *
 * Lets users describe WHAT they want without knowing a brand or SKU
 * (e.g. "a solid immersion blender" or "cordless impact driver under $150")
 * and evaluates suspicious "Was $180, Now $45" anchor-pricing deals.
 */

import { assessDealAuthenticity, findCategoryBenchmark } from './dealAuthenticity.js';
import { DEFAULT_DEAL_FEED_URL } from '../adapters/dealFeedRss.js';

const LOCAL_CATEGORY_PLAYBOOKS = [
  {
    match: /immersion|hand\s*blender/i,
    title: 'Immersion / Hand Blender (Brand-Free Watch)',
    keywords: 'immersion blender|hand blender|braun multiquick|kitchenaid hand blender|cuisinart smart stick',
    reputableBrands: ['Braun MultiQuick', 'Cuisinart Smart Stick', 'KitchenAid', 'Breville Control Grip'],
    typicalStreetCad: '$40–$95 CAD',
    suggestedTargetCad: 49.99,
    scamWarning:
      'Watch out for unknown Amazon third-party immersion blenders claiming "Was $160–$200, Now $40–$50" — $40–$55 is normal everyday pricing for generic models, not a real 75% sale.'
  },
  {
    match: /moca|coax|ethernet\s+over\s+coax|screenbeam|gocoax/i,
    title: 'MoCA 2.5 Network Adapter Kit (2.5GbE)',
    keywords: 'moca 2.5|screenbeam|ecb7250|ecb6250|gocoax|ma2500d|hitron moca',
    reputableBrands: ['ScreenBeam (ECB7250K02)', 'goCoax (MA2500D)', 'Hitron (HTEM4)'],
    typicalStreetCad: '$170–$220 CAD (2-pack)',
    suggestedTargetCad: 179.99,
    scamWarning:
      'Avoid third-party resellers listing 2-packs at $250+ when Amazon direct stock is out; historical real sale lows sit around $140–$175 CAD.'
  },
  {
    match: /drill|impact\s*driver|cordless\s*tool/i,
    title: 'Cordless Drill / Impact Driver Kit (Brushless)',
    keywords: 'brushless drill|impact driver|dewalt 20v|milwaukee m18|milwaukee m12|makita 18v|ryobi brushless',
    reputableBrands: ['DeWalt 20V MAX', 'Milwaukee M12/M18 Fuel', 'Makita 18V LXT', 'Ryobi One+ HP'],
    typicalStreetCad: '$110–$220 CAD (kit w/ battery)',
    suggestedTargetCad: 129.99,
    scamWarning:
      'Ignore off-brand Amazon kits claiming "$299 -> $69"; real Canadian tool sales happen at Home Depot, Canadian Tire, Atlas Tools, and RFD.'
  },
  {
    match: /air\s*fryer/i,
    title: 'Air Fryer (Basket / Dual-Zone)',
    keywords: 'air fryer|ninja air fryer|cosori|instant vortex',
    reputableBrands: ['Ninja', 'Cosori', 'Instant Vortex', 'Philips'],
    typicalStreetCad: '$80–$180 CAD',
    suggestedTargetCad: 89.99,
    scamWarning:
      'Canadian Tire and Amazon often inflate list prices to $250+ for mid-tier air fryers; treat ~$80–$110 CAD as a real sale on 5–6 Qt reputable models.'
  },
  {
    match: /wipe|diaper/i,
    title: 'Baby Wipes & Diapers (PC / Canadian Flyers)',
    keywords: 'pc wipes|baby wipes|diapers|huggies|pampers|sleepovers',
    reputableBrands: ["President's Choice (PC)", 'Huggies', 'Pampers', 'Rascal + Friends'],
    typicalStreetCad: '$5.50–$7.49 (PC 300-ct wipes) / $20 (1,200-ct)',
    suggestedTargetCad: 5.5,
    scamWarning:
      'Compare price per wipe/diaper and check PC Optimum bonus point promos, which often beat raw sticker discounts.'
  }
];

function getActiveAiProvider(config) {
  if (config?.ai?.geminiApiKey) {
    return { provider: 'gemini', model: config.ai.geminiModel || 'gemini-2.5-flash' };
  }
  if (config?.ai?.anthropicApiKey) {
    return { provider: 'claude', model: config.ai.claudeModel || 'claude-3-5-sonnet-latest' };
  }
  return { provider: 'local_heuristic', model: 'built-in-rules' };
}

async function callGeminiJson(prompt, apiKey, model = 'gemini-2.5-flash') {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json'
      }
    })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return JSON.parse(text);
}

async function callClaudeJson(prompt, apiKey, model = 'claude-3-5-sonnet-latest') {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model,
      max_tokens: 900,
      temperature: 0.2,
      messages: [
        {
          role: 'user',
          content: `${prompt}\n\nReturn ONLY valid JSON with no markdown code fences.`
        }
      ]
    })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Claude API HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }
  const data = await res.json();
  const text = data?.content?.[0]?.text || '';
  const cleaned = text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
  return JSON.parse(cleaned);
}

export function getAiStatus(config) {
  const active = getActiveAiProvider(config);
  return {
    ...active,
    geminiConfigured: Boolean(config?.ai?.geminiApiKey),
    claudeConfigured: Boolean(config?.ai?.anthropicApiKey)
  };
}

/**
 * Convert a brand-free user request ("I want a good immersion blender")
 * into structured watchlist suggestions with realistic Canadian street prices.
 */
export async function suggestWatchFromNaturalLanguage(userRequest, config) {
  const query = String(userRequest || '').trim();
  if (!query) {
    throw new Error('Describe the item or tool you want to track.');
  }

  const active = getActiveAiProvider(config);

  if (active.provider === 'gemini' || active.provider === 'claude') {
    const prompt = `You are a skeptical Canadian deal-hunting assistant (CAD currency, postal code ${config?.defaultZipCode || 'A1A 1A1'}).
The user wants to track a product WITHOUT specifying a brand: "${query}".

Return a JSON object with exact keys:
{
  "watchName": "short descriptive watchlist title",
  "keywords": "pipe-separated search keywords for RedFlagDeals RSS / flyer search (e.g. 'immersion blender|hand blender|braun multiquick')",
  "reputableBrands": ["3 to 5 trustworthy brands/models to prioritize"],
  "typicalStreetPriceCad": "realistic everyday Canadian street price range (NOT inflated MSRPs)",
  "suggestedTargetPriceCad": number (realistic genuine sale threshold in CAD),
  "scamWarning": "specific fake-discount / inflated-MSRP trap to watch out for in this category",
  "whereToLook": ["best Canadian stores/flyers to watch"],
  "reasoning": "2-sentence plain-English buying & wait-time advice"
}`;

    try {
      const parsed =
        active.provider === 'gemini'
          ? await callGeminiJson(prompt, config.ai.geminiApiKey, active.model)
          : await callClaudeJson(prompt, config.ai.anthropicApiKey, active.model);

      return {
        provider: active.provider,
        model: active.model,
        suggestion: {
          ...parsed,
          adapter: 'deal_feed_rss',
          feedUrl: DEFAULT_DEAL_FEED_URL
        }
      };
    } catch (err) {
      // Fall back gracefully if API key fails or quota exceeded
      const fallback = buildLocalSuggestion(query);
      fallback.apiFallbackWarning = `Live ${active.provider} call failed (${err.message}); used built-in advisor.`;
      return fallback;
    }
  }

  return buildLocalSuggestion(query);
}

function buildLocalSuggestion(query) {
  const playbook = LOCAL_CATEGORY_PLAYBOOKS.find((p) => p.match.test(query));
  if (playbook) {
    return {
      provider: 'local_heuristic',
      model: 'built-in-rules',
      suggestion: {
        watchName: playbook.title,
        keywords: playbook.keywords,
        reputableBrands: playbook.reputableBrands,
        typicalStreetPriceCad: playbook.typicalStreetCad,
        suggestedTargetPriceCad: playbook.suggestedTargetCad,
        scamWarning: playbook.scamWarning,
        whereToLook: ['RedFlagDeals Hot Deals RSS', 'Flipp Weekly Flyers (Canada)', 'Amazon.ca via CamelCamelCamel', 'Canadian Tire / Costco / Superstore'],
        reasoning: `Matches known Canadian street pricing (${playbook.typicalStreetCad}). Set a real target price of $${playbook.suggestedTargetCad} CAD so fake "Was 3x MSRP" sales are ignored.`,
        adapter: 'deal_feed_rss',
        feedUrl: DEFAULT_DEAL_FEED_URL
      }
    };
  }

  // Generic brand-free query expansion
  const cleaned = query
    .toLowerCase()
    .replace(/\b(i want|looking for|a good|decent|cheap|best|some|any|tool|under \$\d+)\b/g, ' ')
    .replace(/[^a-z0-9\s.-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const budgetMatch = query.match(/under\s*\$?\s*(\d+(?:\.\d{1,2})?)/i);
  const bench = findCategoryBenchmark(query);
  const target = budgetMatch
    ? Number(budgetMatch[1])
    : bench
      ? Math.round((bench.typicalLow + (bench.typicalHigh - bench.typicalLow) * 0.35) * 100) / 100
      : null;

  return {
    provider: 'local_heuristic',
    model: 'built-in-rules',
    suggestion: {
      watchName: `${cleaned || query} (Brand-Free Watch)`,
      keywords: cleaned || query,
      reputableBrands: bench?.reputableBrands || ['Add GEMINI_API_KEY or ANTHROPIC_API_KEY in .env for AI brand recommendations'],
      typicalStreetPriceCad: bench ? `$${bench.typicalLow}–$${bench.typicalHigh} CAD` : 'Varies (verify against CamelCamelCamel / RedFlagDeals)',
      suggestedTargetPriceCad: target,
      scamWarning:
        'Be skeptical of any >60% off listing from an unfamiliar brand whose "Was" price is far above normal Canadian street prices.',
      whereToLook: ['RedFlagDeals Hot Deals RSS', 'Flipp Weekly Flyers', 'ca.camelcamelcamel.com'],
      reasoning:
        'Created a brand-free keyword watcher on RedFlagDeals Canada RSS. Add a Gemini or Claude API key in .env to get deeper model recommendations and live AI deal audits.',
      adapter: 'deal_feed_rss',
      feedUrl: DEFAULT_DEAL_FEED_URL
    }
  };
}

/**
 * Audit a specific deal ("Was $180, Now $45") for fake-MSRP / anchor scams.
 * Runs deterministic rules first and optionally enriches with Gemini/Claude.
 */
export async function auditDealWithAi({ title, currentPrice, claimedRegularPrice, history = [] }, config) {
  const baseline = assessDealAuthenticity({
    title,
    currentPrice: Number(currentPrice),
    claimedRegularPrice: claimedRegularPrice ? Number(claimedRegularPrice) : null,
    history
  });

  const active = getActiveAiProvider(config);
  if (active.provider !== 'gemini' && active.provider !== 'claude') {
    return {
      provider: 'local_heuristic',
      ...baseline
    };
  }

  const prompt = `You are a skeptical Canadian consumer advocate auditing a retail "sale" for fake anchor pricing / inflated MSRP scams.
Product: "${title}"
Current Price: $${Number(currentPrice).toFixed(2)} CAD
Claimed "Was / Regular" Price: ${claimedRegularPrice ? `$${Number(claimedRegularPrice).toFixed(2)} CAD` : 'Not provided'}

Evaluate whether the claimed regular price is realistic or an inflated fake MSRP designed to trick shoppers into thinking a normal street price is a massive discount.
Return JSON:
{
  "verdict": "GENUINE" | "UNVERIFIED_DISCOUNT" | "FAKE_MSRP_ANCHOR",
  "estimatedRealStreetPriceCad": "e.g. $40-$55 CAD",
  "isWorthBuying": boolean,
  "explanation": "2-3 concise sentences explaining why this is a real deal or a fake markup"
}`;

  try {
    const aiAudit =
      active.provider === 'gemini'
        ? await callGeminiJson(prompt, config.ai.geminiApiKey, active.model)
        : await callClaudeJson(prompt, config.ai.anthropicApiKey, active.model);

    return {
      provider: active.provider,
      model: active.model,
      ...baseline,
      verdict: aiAudit.verdict || baseline.verdict,
      isSuspicious: (aiAudit.verdict || baseline.verdict) !== 'GENUINE',
      aiAudit
    };
  } catch (err) {
    return {
      provider: 'local_heuristic',
      ...baseline,
      apiFallbackWarning: `Live ${active.provider} audit failed (${err.message}); used built-in scam rules.`
    };
  }
}
