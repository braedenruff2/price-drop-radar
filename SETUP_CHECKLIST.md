# Final Setup Checklist (What Only You Can Do)

Everything that could be automated has already been built and configured in `C:\Users\homelab\.gemini\antigravity\scratch\price-drop-radar`:
- Canadian watchlist pre-loaded (ScreenBeam MoCA 2.5, PC Baby Wet Wipes, Diapers, Bananas, Chicken, Beef Steak)
- RedFlagDeals Canada Hot Deals RSS feed wired and verified
- Google Chrome Startup shortcut added to `homelab`'s Windows Startup folder so Chrome launches automatically on every reboot
- Daily Scheduled Automation (`Daily Price & Flyer Drop Check`, 9:00 AM Atlantic Time) created (starts **DISABLED** until you click Enable)

## The 3 Quick Things Left for You

### 1. Enable Chrome Remote Debugging Once (in the `homelab` Account)
1. Switch to the `homelab` Windows user once and open Google Chrome.
2. In the Chrome address bar, go to: `chrome://inspect/#remote-debugging`
3. Turn **Remote Debugging** ON.
4. Leave Chrome open (you can switch back to `Sennin` or lock the screen).
   - *After reboots:* Because Chrome is now in `homelab`'s Startup folder and remembers that setting, you won't have to repeat this!

### 2. Set Your Real Email & Postal Code (`.env`)
Open `.env` in this folder and update:
- `DEFAULT_ZIP_CODE=` â†’ your real Canadian postal code (e.g. `B3H 4R2`)
- `ALERT_TO_EMAIL=` â†’ your real email address
- To send real emails via SMTP (instead of local previews in `data/outbox/`):
  - Set `EMAIL_MODE=smtp`
  - Set `SMTP_USER=` to your Gmail address
  - Set `SMTP_PASS=` to a 16-character **Gmail App Password** (from https://myaccount.google.com/apppasswords)
  - *(Alternative: install & sign into the official **Gmail** plugin in Antigravity.)*

### 3. Enable the Daily Automation
Click **Enable** on the **Daily Price & Flyer Drop Check** card in Antigravity (or in the Automations dashboard).
- You can click the card anytime to adjust the **9:00 AM Atlantic Time** schedule or edit your postal code/items.
- Every run saves a dated Markdown report in `reports/YYYY-MM-DD.md` and emails you a formatted digest when sales/drops are found (plus notes any store that threw a CAPTCHA).

