# Price Drop Radar — Autopilot Cloud Plan

status: active

## Goal
Personal Canadian (CAD) online + local store price-drop, weekly flyer, and clearance tracker with:
- Mobile-first offline-capable web app (`app/www/`) bundled into a self-updating Android APK (`dist/PriceDropRadar.apk`)
- 5-year interactive price-history graphs with low/median/target overlays and CamelCamelCamel/Keepa CSV import
- Fake-sale / inflated-MSRP anchor scam detection
- Encrypted PC Link (`pc/pdr_pc.mjs`) for direct conversations with Claude (`claude -p`) or Gemini (`agy`) on the user's PC, plus LAN/Tailscale pairing
- In-app "Note for autopilot" footer bar synced via PC Link to private Drive (`Wellness (private)/price-drop-radar/autopilot-notes.md`)

## Build & Test
- Full test suite: `node tests/run-all.cjs` (unit tests, 5-year chart math, fake-sale guard, PC Link HTTPS pairing/auth/mock AI chat, Java `Assets`/`PcLink` compile & unit checks when `javac` is present).
- APK build (when `BT` and `ANDROID_JAR` + real signing key `PDR_KEYSTORE` are available): `bash tools/build-apk.sh`.

## Task List
- [ ] P1 [any]: Add CamelCamelCamel / Keepa CSV and pasted table parser in `app/www/chart.js` with unit tests for multi-year date ranges (2021–2026) and outlier handling.
- [ ] P2 [any]: Add per-unit price comparison calculator (e.g., $/wipe, $/diaper, $/100g, $/lb) in the watchlist & flyer comparison view so bulk vs. sale packs compare fairly.
- [ ] P3 [any]: Expand Canadian category street-price benchmarks in `src/services/dealAuthenticity.js` and `app/www/scam-guard.js` (kitchen appliances, power tools, networking gear, baby supplies, pantry staples).
- [ ] P4 [any]: Add price-drop cadence estimator ("typically drops every N days; next likely sale window") on the 5-year price graph card, backed by unit tests.
- [ ] P5 [any]: Add offline-first watchlist sync between Android WebView (`localStorage`) and PC Link (`/v1/sync`) with last-write-wins merge and conflict tests.
- [ ] P6 [any]: Add multi-PC failover tests for `android/src/app/pricedropradar/PcLink.java` against the live Node HTTPS server (`pc/pdr_pc.mjs`), verifying main PC -> home-lab fallback and Tailscale IP allowlisting.
- [ ] P7 [any]: Add in-app "What's new" banner (`app/www/news.js`, matching Singing Helper) highlighting each new shipped APK feature.
- [ ] P8 [any]: Add RedFlagDeals / RSS feed deduplication and Canadian store tag extraction (Amazon.ca, Costco, Atlantic Superstore, No Frills, Sobeys, Canadian Tire, Best Buy Canada).
- [ ] P9 [drive]: Wire Google Drive `Wellness (private)/price-drop-radar/autopilot-notes.md` reply sync back into the app's "Note for autopilot" badge.
- [ ] P10 [any]: Add Playwright mobile-viewport e2e walkthrough (`tests/e2e/`) verifying 5-year chart zoom, fake-sale checker, autopilot notes drawer, and PC Link settings screen without internet access.
