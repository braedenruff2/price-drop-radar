# Price Drop Radar (Autopilot Project)

A personal Canadian (CAD) online & local store **price-drop, weekly flyer, and clearance tracker** built in the same autopilot style as **Wellness**, **Loudbook**, and **Singing Helper**:

- **Mobile-first offline web app + self-updating Android APK (`dist/PriceDropRadar.apk`):** Bundled in `android/` (`app.pricedropradar`), checks your paired PC Link first and GitHub (`braedenruff2/price-drop-radar/main/dist/`) second, and updates itself when you leave the app.
- **5-Year Interactive Price History Graphs (`app/www/chart.js`):** View `3M`, `1Y`, `3Y`, `5Y`, and `All` trends with 5-year low, observed median street price, target price overlay, drop cadence ("drops every ~X days"), shelf price logging, and CamelCamelCamel/Keepa CSV import (retaining 2,000+ daily snapshots per item).
- **Direct Chat with Claude or Gemini via PC Link (`pc/pdr_pc.mjs`):** Encrypted HTTPS (pinned certificate + PBKDF2 one-time pairing code, LAN + Tailscale) calling your own signed-in **Claude Code CLI (`claude -p`)** and **Antigravity CLI (`agy`)** on your PC—zero paid API keys required.
- **Fake-Sale / Inflated-MSRP Anchor Scam Guard (`src/services/dealAuthenticity.js`, `app/www/scam-guard.js`):** Automatically catches and suppresses anchor-pricing traps like *"Immersion Blender — Was $180, Now $45 (75% OFF!)"* using observed price-history medians and realistic Canadian category street-price benchmarks.
- **"💡 Note for autopilot" Bar on Every Screen (`app/www/notes.js`):** Jot bugs, ideas, or new store/item requests right from your phone or PC; syncs via PC Link into Google Drive `Wellness (private)/price-drop-radar/autopilot-notes.md` so the next Claude/Gemini autopilot run handles your notes first.
- **Honest Store Feasibility Matrix (`src/registry/stores.js`):** Clearly distinguishes supported sources (RedFlagDeals RSS, Shopify, Schema.org, official APIs) from stores whose in-store clearance or anti-bot walls prevent reliable automated tracking.

## Quick Start (PC & Phone)
1. **Run on PC:** Double-click `Start Price Drop Radar.bat` (opens `http://127.0.0.1:3456`).
2. **Link your Phone (home Wi-Fi or Tailscale):** Double-click `Set up PC link.bat` once (or `Pair a phone.bat` later), then on your phone open **Settings > PC Link > Find my PC** (or enter your Tailscale IP) and enter the pairing code.
3. **Publish & Auto-Build APK on GitHub:** Double-click `Turn on app updates.bat` once to push to `braedenruff2/price-drop-radar`. GitHub Actions builds `PriceDropRadar.apk` automatically (`releases/latest`); install it once on your Pixel, allow **"Install unknown apps"** in **Settings > App updates**, and future updates install themselves.

## Testing
```bash
node tests/run-all.cjs
```
All suites must pass before pushing to `main` (see `.autopilot/agents.md`).
