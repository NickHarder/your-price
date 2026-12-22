# Your Price: Chrome Web Store listing

## Name

Your Price

## Summary (125 characters; the manifest's description)

Moves the "set using your personal data" notice to the price and checks it signed out. Nothing about you leaves your browser.

## Description

Some prices are set for you, from what a shop knows about you. Your Price shows you when.

- Finds the notice New York requires, "This price was set by an algorithm using your personal data", and Connecticut’s from July 2027, on shops, delivery apps, tickets and travel.
- Reads the notice EU law requires too, that a price was personalized by an automated decision, in English, German, French, Spanish, Italian and Dutch.
- Looks inside checkout frames and pop-ups, where shops often put it.
- Puts one line right under the price it is about, and says where the shop put its own: in small print, further down, or out of sight.
- On a checkout pop-up with no price nearby, shows a small banner with a button that takes you to the shop’s notice.
- Tells you in the popup what it found on this page, and turns off for any site with one press.
- Keeps a list of the sites that said they set a price for you, in your browser.
- If you turn it on: on Amazon and Walmart, loads the product again without your cookies and shows the signed-out price when it differs by at least a dollar and 2%. It compares prices in US dollars.

A different signed-out price has ordinary causes too, like your delivery address or a member price. The line says so, and when Amazon shows another seller's price signed out, nothing is compared. So Your Price shows what each page said and leaves the judgment to you. It has no account, no analytics and no server. The signed-out check is the only request it makes, and it carries no cookies and nothing from your page. Nothing about you leaves your browser.

## Category

Shopping (Privacy & Security as a second choice).

## Single purpose

Shows the person, next to a price, when that price was set using their personal data: from the
shop's own notice, and, if they turn it on, from the price a signed-out visitor sees.

## Permission justifications

- **Content script on https sites, frames included**: the notice New York and the EU require can
  appear on any shop, delivery app, rideshare or ticket site, at any address, and in a checkout's
  frame from another address, so no shorter list would do. Frames too small to read are left alone.
  Sites that set no prices this way (mail, search, chat, social, documents, .gov) are excluded in
  the manifest. The script reads the page's text to find
  it and adds one line under the price. It makes no network requests.
- **storage**: keeps the two switches, the sites the person turned it off on and the list of
  sites that showed the notice in local storage, neither list from a private window; keeps the
  last 30 minutes of signed-out results in session memory.
- **Optional host permissions, www.amazon.com and www.walmart.com**: asked for only
  when the person turns on the signed-out check, and given back when they turn it off. The
  service worker loads the product page the person is on once more, without cookies, to read the
  signed-out price.

## Remote code

No. Every script and list is in the package.

## Data usage (privacy practices tab)

Chrome asks for data an extension handles in the browser too, even when none of it is sent. Tick:

- **Website content**: it reads the page's text and tooltips to find the notice and the prices near
  it, and on Amazon and Walmart product pages, with the signed-out check on, the product's id, title,
  seller and price. The page's text is never stored. The price from a signed-out check is kept in memory
  for 30 minutes.
- **Web history**: it keeps, in local storage in this browser, each site that showed the notice, the
  notice's wording and place, and when and how often it was seen, and the sites the person turned it
  off on. The person can forget the list of notices in the popup.

Tick nothing else. Nothing about the person is sent anywhere. With the signed-out check on, the
product page's address is loaded again from the same shop, without cookies.

- Certify: not sold to third parties; not used or transferred for purposes unrelated to the single
  purpose; not used for creditworthiness or lending.

## Privacy policy URL

https://nickharder.github.io/plot-armor-site/your-price/privacy.html (a copy of `src/privacy.html`
in the plot-armor-site repository, with a "Your Price" section on `support.html`).

## Images and video

Made from the built extension on the made-up pages `store/demo-shop.html` (a delivery checkout)
and `store/demo-product.html` (a product page), in the family's frames (`tools/store-frames.ts`),
by `node tools/make-store-images.ts` and `node tools/make-promo-videos.ts` after `npm run build`:

| File | What it shows |
|---|---|
| `store/images/screenshot-1-effect.png` | "See when a price is about you." An order's total with the line under it. |
| `store/images/screenshot-2-before-after.png` | "Out of the small print." The total and its small print without Your Price, and the total with it. |
| `store/images/screenshot-3-popup.png` | "See which sites priced you." The popup. |
| `store/images/screenshot-4-control.png` | "Check the signed-out price." The signed-out line on a product page. |
| `store/images/screenshot-5-privacy.png` | "Nothing about you leaves your browser." The icon and four privacy facts. |
| `store/images/promo-tile-440x280.png` | Small promo tile: icon and name, full bleed in crimson. |
| `store/images/marquee-tile-1400x560.png` | Marquee tile, in crimson: icon, name, "An extension by Nick Harder" and the total with the line. |
| `store/promo-trailer.mp4` | 30 seconds, 1920x1080, with music in C major, for the listing's YouTube video: an order's total ("Your total is $41.23."), a ring round its small print ("Is that the price for everyone?"), the family's blade cutting the small print away ("Your Price reads the small print."), Your Price's line in its place ("This price was set using your data."), and the end card. |
| `store/promo-video.mp4` | 15 seconds, 1280x720, with music, for X and LinkedIn: the same order, with "Is this price personal?", "Your Price tells you." and the line, then the end card. |
| `store/promo-short.mp4` | The same 15 seconds upright, 1080x1920, for Shorts, Reels and TikTok. |

The captions are drafts for the owner's review.
