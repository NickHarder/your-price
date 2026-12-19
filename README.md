# Your Price

A Chrome extension that shows you when a price is about you. It moves a shop's "set using your
personal data" notice next to the price, and, if you turn it on, checks what the same product
costs signed out. Nothing about you leaves your browser.

Part of the same family as No Sale, Plainlink, Plot Armor, Stand-In, Same Size and Pen Name: one
quiet change to the page, made on your device.

## What it does

- **The notice line** (on by default, every site, top frame only). New York has required
  "THIS PRICE WAS SET BY AN ALGORITHM USING YOUR PERSONAL DATA" since November 10, 2025
  (General Business Law § 349-a); Connecticut requires "THIS PRICE WAS INCREASED USING YOUR
  PERSONAL DATA" from July 1, 2027. When a page gives either, or words close to them, Your Price
  puts one line under the price it is about and says where the shop put its own: next to the
  price, in small print, further down, or out of sight (a collapsed section, a closed dialog, a
  tooltip). With no price near, as on a checkout pop-up, a banner at the top says so, with
  "Show me". Pages that only quote the law (long paragraphs, quoted words, privacy, terms and help
  pages) get nothing. It watches what a page adds later, since checkouts draw the notice late.
- **The list of sites** in the popup: each site that showed the notice, when, and where it put it.
- **The signed-out check** (off by default; Amazon, Walmart, Target). Turning it on asks Chrome
  for access to those shops. On a product page the service worker loads the same address again
  with no cookies; the content script reads that price the way it reads yours (Same Size's
  reader). It shows a difference only when it is at least $1 and 2%, and only after a second
  load agrees: "Signed out, this shows $41.99. You see $43.99." with a "Why prices differ" link.
  The same price says so quietly. A robot check or any page it can't read says nothing.

The plan it carries out is [Your Price: plan](https://claude.ai/artifact/G9kixb5JJdiKNDuMZemwfM).

## Commands

```bash
npm ci
npm run typecheck && npm run lint && npm test   # strict tsc, Biome, unit tests
npm run e2e                                     # build with the shops granted, then Chromium on made-up pages, with axe
npm run build                                   # dist/, to load unpacked at chrome://extensions
npm run package                                 # your-price-<version>.zip for the Web Store
node tools/make-icons.ts                        # redraw the PNG icons from src/icons/*.svg
node tools/make-store-images.ts                 # after a build: the store screenshots and tiles
node tools/make-promo-videos.ts                 # after a build: the trailer, the 15-second cut and the upright short
```

## Layout

| Path | What it is |
|---|---|
| `src/disclosure.ts` | The laws' wordings and the matcher that tells a notice from a quote. Pure. A new state is one entry. |
| `src/page-scan.ts` | Finds a notice in the page (text, small print, hidden, tooltips), where it is, and the price it is about. |
| `src/comparison.ts` | The signed-out check's rule: $1 and 2%, confirmed twice. Pure. |
| `src/product-page.ts` | Reads a product page's id, title and price; shared with Same Size. |
| `src/line-view.ts` | Every sentence on the page and in the popup. Pure. |
| `src/sites.ts`, `src/settings.ts`, `src/session-keys.ts` | What is kept, and where. |
| `src/content-script.ts` | Draws the line and the banner, keeps the list, runs the check. |
| `src/background.ts`, `src/signed-out-address.ts` | The service worker and the one address it may load signed out. |
| `src/popup.*`, `src/welcome.html`, `src/privacy.html` | The family's popup, welcome page and privacy page. |
| `store/`, `docs/store/listing.md` | The store images and videos, the made-up pages they're taken on, and the listing's text. |
