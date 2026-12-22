/**
 * Your Price end to end: the built extension in Chromium, on made-up pages served in place of real
 * ones. A delivery page with the notice in small print gets a line under its price and is listed
 * in the popup; a checkout pop-up with no price near gets the banner; a page that quotes the law
 * gets nothing; an Amazon-like product page whose signed-out copy has another price gets both
 * prices under it; the popup and the pages pass axe; switched off, nothing is shown.
 *
 * The build grants the three shops in its manifest (`YOUR_PRICE_GRANT_SHOPS=1`), since a test
 * browser can't answer Chrome's permission prompt.
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { type BrowserContext, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/** The built extension. */
const BUILT_EXTENSION_FOLDER = join(import.meta.dirname, "..", "dist");

/** A made-up delivery site, never a real one. */
const DELIVERY_ADDRESS = "https://order.example-eats.test/store/thai-house";

/** The same site's checkout, where the notice comes in a pop-up after the page loads. */
const CHECKOUT_ADDRESS = "https://order.example-eats.test/checkout";

/** An article page that quotes the law. */
const ARTICLE_ADDRESS = "https://news.example-paper.test/2026/12/pricing-law";

/** A product on Amazon's address, served by the test in Amazon's markup but nothing of its look. */
const PRODUCT_ADDRESS = "https://www.amazon.com/Example-Headphones/dp/B0EXAMPLE1";

/** The made-up delivery page: the notice in 10-pixel print under the order's total. */
const DELIVERY_PAGE = `<!doctype html><html lang="en"><head><title>Thai House</title></head><body style="font: 16px sans-serif">
  <main><h1>Thai House</h1>
    <section class="order">
      <p>Pad thai, 1 × </p>
      <div class="total"><span style="font-size: 28px; font-weight: 700">$43.99</span> <span>incl. $3.49 fees</span></div>
      <p style="font-size: 10px; color: #999">THIS PRICE WAS SET BY AN ALGORITHM USING YOUR PERSONAL DATA</p>
    </section>
    <footer style="margin-top: 900px">Example Eats</footer>
  </main></body></html>`;

/** The checkout: the notice arrives a second later in a dialog with no price in it. */
const CHECKOUT_PAGE = `<!doctype html><html lang="en"><head><title>Checkout</title></head><body>
  <main><h1>Checkout</h1><p>Review your order.</p></main>
  <script>setTimeout(() => {
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.innerHTML = "<p>New York law requires that we make the following disclosure:</p><p>This price was set by an algorithm using your personal data.</p><button>Got it</button>";
    document.body.append(dialog);
  }, 1500);</script></body></html>`;

/** The article: the wording quoted inside a paragraph. */
const ARTICLE_PAGE = `<!doctype html><html lang="en"><head><title>Pricing law</title></head><body><main>
  <h1>What New York's pricing law means for you</h1><span>Fines: $1,000</span>
  <p>Shops must now show “This price was set by an algorithm using your personal data” next to a price.</p>
  </main></body></html>`;

/** The product page in Amazon's markup, at a price that depends on whether cookies came with it. */
function productPage(priceDollars: string): string {
  return `<!doctype html><html lang="en"><head><title>Headphones</title></head><body><main>
    <span id="productTitle">Example Headphones</span>
    <div id="corePriceDisplay_desktop_feature_div"><span class="a-price priceToPay"><span class="a-offscreen">$${priceDollars}</span><span aria-hidden="true" style="font-size: 28px">$${priceDollars}</span></span></div>
    <p>Free returns.</p>
  </main></body></html>`;
}

let context: BrowserContext;
let extensionId: string;
/** How many times the product was loaded without cookies. */
let signedOutLoads = 0;

beforeAll(async () => {
  const profileFolder = mkdtempSync(join(tmpdir(), "your-price-profile-"));
  context = await chromium.launchPersistentContext(profileFolder, {
    channel: "chromium",
    locale: "en-US",
    args: [
      `--disable-extensions-except=${BUILT_EXTENSION_FOLDER}`,
      `--load-extension=${BUILT_EXTENSION_FOLDER}`,
    ],
  });
  await context.route("https://order.example-eats.test/**", (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: route.request().url().includes("checkout") ? CHECKOUT_PAGE : DELIVERY_PAGE,
    }),
  );
  await context.route("https://news.example-paper.test/**", (route) =>
    route.fulfill({ contentType: "text/html; charset=utf-8", body: ARTICLE_PAGE }),
  );
  await context.route("https://www.amazon.com/**", async (route) => {
    const cookies = (await route.request().allHeaders()).cookie ?? "";
    const signedIn = cookies.includes("session-id=");
    if (!signedIn) {
      signedOutLoads += 1;
    }
    await route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: productPage(signedIn ? "43.99" : "41.99"),
    });
  });
  await context.addCookies([
    { name: "session-id", value: "made-up", domain: ".amazon.com", path: "/", secure: true },
  ]);
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  extensionId = new URL(worker.url()).host;
  for (const page of context.pages()) {
    if (page.url().includes("welcome.html")) {
      await page.close();
    }
  }
});

afterAll(async () => {
  await context.close();
});

/** Open the extension's popup. */
async function openPopup(): Promise<Page> {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.locator("#sites-summary").filter({ hasText: /./ }).waitFor();
  return popup;
}

/** Fold a locator's words. */
async function wordsOf(page: Page, selector: string): Promise<string> {
  return ((await page.locator(selector).first().textContent()) ?? "").replace(/\s+/g, " ").trim();
}

/** The accessibility violations axe finds on a page. */
async function axeViolations(page: Page, include?: string): Promise<string[]> {
  const builder = new AxeBuilder({ page }).withTags([
    "wcag2a",
    "wcag2aa",
    "wcag21aa",
    "best-practice",
  ]);
  const results = await (include === undefined ? builder : builder.include(include)).analyze();
  return results.violations.map((violation) => `${violation.id}: ${violation.help}`);
}

describe("Your Price, end to end", () => {
  it("puts a line under the price when the notice is in small print", async () => {
    const page = await context.newPage();
    await page.goto(DELIVERY_ADDRESS);
    await page.locator("your-price-line .line").waitFor({ timeout: 10_000 });
    expect(await wordsOf(page, "your-price-line .line")).toBe(
      "Your Price This price was set by an algorithm using your personal data. The shop says so in small print. Show the shop’s notice Turn off here",
    );
    // The line follows the price's block, so the price and the fees beside it stay together.
    const before = await page
      .locator("your-price-line")
      .evaluate((line) => line.previousElementSibling?.textContent);
    expect(before).toBe("$43.99 incl. $3.49 fees");
    expect(await axeViolations(page, "your-price-line")).toEqual([]);
    await page.close();
  });

  it("shows a banner for a notice that arrives in a pop-up with no price", async () => {
    const page = await context.newPage();
    await page.goto(CHECKOUT_ADDRESS);
    const banner = page.locator("your-price-banner .banner");
    await banner.waitFor({ timeout: 10_000 });
    expect(await wordsOf(page, "your-price-banner .banner p")).toBe(
      "This page says a price here was set using your personal data.",
    );
    await page.locator("your-price-banner button", { hasText: "Show me" }).click();
    await expect
      .poll(() =>
        page
          .locator("[role=dialog] p")
          .nth(1)
          .evaluate((notice) => (notice as HTMLElement).style.outline),
      )
      .toContain("solid");
    await page.keyboard.press("Escape");
    await expect.poll(() => page.locator("your-price-banner").count()).toBe(0);
    await page.close();
  });

  it("says nothing on a page that only quotes the law", async () => {
    const page = await context.newPage();
    await page.goto(ARTICLE_ADDRESS);
    await page.waitForTimeout(2000);
    expect(await page.locator("your-price-line, your-price-banner").count()).toBe(0);
    await page.close();
  });

  it("lists the site in the popup, which passes axe", async () => {
    const popup = await openPopup();
    expect(await wordsOf(popup, "#sites-summary")).toBe("1 site said it set a price for you.");
    expect(await wordsOf(popup, "#sites-list .site-name")).toBe("order.example-eats.test");
    // Seen twice: the store page, then the checkout, where it was away from any price.
    expect(await wordsOf(popup, "#sites-list .site-detail")).toMatch(
      / · away from the price · 2 times$/,
    );
    expect(await axeViolations(popup)).toEqual([]);
    await popup.close();
  });

  it("shows both prices when the signed-out page shows another", async () => {
    const popup = await openPopup();
    await popup.evaluate(() => chrome.storage.local.set({ yourPriceCheckOn: true }));
    await expect
      .poll(async () => {
        await popup.reload();
        return popup.locator("#check-switch").getAttribute("aria-checked");
      })
      .toBe("true");
    const page = await context.newPage();
    await page.goto(PRODUCT_ADDRESS);
    await page.locator("your-price-line .line").waitFor({ timeout: 20_000 });
    expect(await wordsOf(page, "your-price-line .line")).toBe(
      "Your Price Signed out, this shows $41.99. You see $43.99. A delivery address or member price can do this. Why prices differ Turn off here",
    );
    expect(signedOutLoads).toBe(2);
    await popup.reload();
    await expect
      .poll(() => wordsOf(popup, "#last-check"))
      .toBe("Last check, Amazon: a different price signed out.");
    await page.close();
    await popup.close();
  });

  it("has a welcome page and a privacy page that pass axe", async () => {
    for (const pageName of ["welcome.html", "privacy.html"]) {
      const page = await context.newPage();
      await page.goto(`chrome-extension://${extensionId}/${pageName}`);
      expect(await axeViolations(page)).toEqual([]);
      await page.close();
    }
  });

  it("shows nothing once the notices are switched off", async () => {
    const popup = await openPopup();
    await popup.locator("#notices-switch").click();
    await expect
      .poll(() => popup.locator("#notices-switch").getAttribute("aria-checked"))
      .toBe("false");
    await popup.close();
    const page = await context.newPage();
    await page.goto(DELIVERY_ADDRESS);
    await page.waitForTimeout(2000);
    expect(await page.locator("your-price-line").count()).toBe(0);
    await page.close();
  });
});
