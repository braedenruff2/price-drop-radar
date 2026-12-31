# Claude Autopilot Log (Price Drop Radar)

Technical log only — no personal data.

- 2026-12-31: [claude] Fixed unattended browser checks. Cause: the scheduled run has no Hub window for the built-in browser, and the user's own Chrome waits on an "Allow remote debugging?" prompt. Added `src/services/browser.js` (own headless Chrome/Edge, throwaway profile, no new dependencies) and `src/services/flyerService.js`; new commands `node src/cli.js flyers [itemId]` and `node src/cli.js browse <url>`. Searches run one at a time: with three tabs at once most Flipp searches returned nothing. Atlantic Superstore and CamelCamelCamel refuse automated browsers (HTTP 403); reported, not bypassed.
- 2026-12-31: [claude] Privacy test no longer contains the values it guards against (read from untracked `.env`, plus general email/postal patterns), and `tools/publish.bat` stops if it fails.
