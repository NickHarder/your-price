# Privacy Policy — Your Price

**Last updated:** December 2026

**Nothing about you leaves your browser.** Your Price runs locally in Chrome to surface personalized-pricing disclosures next to product prices and, only when you explicitly enable it, check what a product costs signed out.

## Data Collection, Analytics, and Accounts

- **No accounts:** Your Price does not require or support user accounts.
- **No analytics or telemetry:** Your Price collects zero usage analytics, crash reports, or tracking metrics.
- **No personal data transmission or sale:** Your Price never transmits, shares, or sells your personal data, browsing history, or page content to the developer or any third party.

## What Your Price Reads

- **HTTPS pages and frames (`https://*/*`):** Your Price inspects page text and tooltip text locally to detect legally required personalized or algorithmic pricing notices (such as NY GBL § 349-a, CT personalized pricing disclosures, and EU Directive 2011/83/EU Article 6(1)(ea)) and locate nearby prices. It excludes common mail, document, search, chat, social, and `.gov` sites in its manifest, and ignores anything you type.
- **Optional signed-out price check (off by default):** Only if you turn on the signed-out check and grant Chrome's optional host permissions for `https://www.amazon.com/*` and `https://www.walmart.com/*`, Your Price reads the product ID, title, seller, and displayed price on those product pages.

## Network Requests

- By default, Your Price makes **zero network requests**.
- Only when you opt in to the signed-out price check, the extension's background service worker reloads the current product URL from the same retailer without your cookies (and once more 3 seconds later if prices differ to confirm). The retailer sees a standard signed-out request for that product URL from your browser's IP address, just like any anonymous visitor. No data is ever sent to Nick Harder or any third-party server.

## Local Storage (`chrome.storage`)

Your Price uses Chrome's local extension storage strictly on your device (never synced off-device):

- **`chrome.storage.local`:** Stores your on/off switches, sites where you disabled Your Price, and a local list of sites that displayed a pricing notice (site name, disclosure wording category, notice placement, timestamp, and count). Nothing is saved to persistent storage from incognito/private windows.
- **`chrome.storage.session` (in memory only):** Temporarily caches signed-out price check results (with your displayed price) for 30 minutes and the status of the last check. Cleared automatically when Chrome closes.

## Deleting Your Data

- Click **"Forget this list"** in the extension popup to clear the recorded list of sites.
- Turn off the signed-out check in the popup to revoke the optional Amazon and Walmart host permissions.
- Uninstall Your Price from Chrome to delete all locally stored extension data.

## Contact

If you have privacy questions or want to report an issue, email **me@nickharder.dev** or open an issue at <https://github.com/NickHarder/your-price/issues>.
