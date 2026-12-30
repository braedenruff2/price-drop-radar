# Two agents, one repo (Claude and Gemini)
Both autopilots work on `main` of `braedenruff2/price-drop-radar`. These rules keep them from colliding. Both must follow them (same convention as `braedenruff2/wellness` and `braedenruff2/singing-helper`).

## Who can do what
Either agent can take any task or improve any part of the app by claiming it first:
- Building the signed APK (`dist/PriceDropRadar.apk`, `dist/version.json`, `dist/version.txt`) needs the signing key (`price-drop-radar.keystore`, kept in Google Drive `Wellness (private)` or GitHub Actions secret `KEYSTORE_B64`, NEVER committed to git).
- Never commit `dist/` built with an ad-hoc/mismatched key — Android will refuse to update over the installed app. Never commit any `.keystore`, `.env`, personal email, postal code, or private notes.
- Two agents editing the same file at once is the main risk: claim the task, keep commits small, push often.

## Claims (so nobody does the same task twice)
- Each agent has its own claims file: `.autopilot/claims-claude.md`, `.autopilot/claims-gemini.md`. Never edit the other's.
- Before starting a task: add `- <task id> | <ISO time>` to your file, commit, push. Then read the other agent's file (and remote branches): if they claimed it earlier, drop yours.
- At most ONE open claim at a time. A claim older than 8 hours is void. Remove your claim when done and mark the task done in `.autopilot/cloud-plan.md`.

## Logs
- Claude: `.autopilot/cloud-log.md`. Gemini: `.autopilot/log-gemini.md`. Append only to your own.
- Technical only. This repo is public: nothing personal, ever.

## Every push
1. `git fetch origin && git rebase origin/main` (never force-push, never rewrite pushed history).
2. Run the FULL test suite after the rebase: `node tests/run-all.cjs`. It must end with `all N suites passed`.
3. Small commits starting with `[claude]` or `[gemini]`.
4. If the full suite cannot run in your environment, push to `claude-work` or `gemini-work` instead; the other agent merges after running the full suite.

## Cross-review
Start each run by reading the other agent's commits since your last run. Fix real bugs with a test that fails on the old code (claim it first); don't rewrite working code for style.

## Shared rules
- Public repo: NO personal data, NO email addresses, NO postal codes, NO API keys, NO keystores.
- No paid services or required API keys for core use: direct AI chat runs through his own PC Link (`claude -p` / `agy` Antigravity CLI), with zero-key local fallbacks.
- Never solve, click through, or bypass CAPTCHAs or anti-bot walls; report blocked stores transparently.
- Always guard against fake-sale / inflated-MSRP anchor discounts (e.g., "Was $180, Now $45" when $45 is normal street price).
