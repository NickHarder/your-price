/**
 * Your Price on pages that misbehave the way real shops do: one that never stops changing and
 * hides elements it doesn't know, one that carries a notice it hasn't given, one that changes
 * product without a load; and the site's own switch, from the line and from the popup.
 *
 * The build grants the shops in its manifest (`YOUR_PRICE_GRANT_SHOPS=1`), as in
 * `extension.e2e.ts`.
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { type BrowserContext, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/** The built extension. */
const BUILT_EXTENSION_FOLDER = join(import.meta.dirname, "..", "dist");

/** A delivery page with the notice in small print. */
const ORDER_ADDRESS = "https://order.example-shop.test/basket";
const ORDER_PAGE = `<!doctype html><html lang="en"><head><title>Basket</title></head><body><main>
  <section><p><b style="font-size: 24px">$43.99</b></p>
  <p style="font-size: 10px">THIS PRICE WAS SET BY AN ALGORITHM USING YOUR PERSONAL DATA</p></section>
  </main></body></html>`;

/** A page that never stops changing, whose notice comes late, on a shop that hides unknown elements. */
const BUSY_ADDRESS = "https://busy.example-shop.test/cart";
const BUSY_PAGE = `<!doctype html><html lang="en"><head><title>Cart</title>
  <style>:not(:defined) { visibility: hidden; display: none }</style></head><body>
  <main><p id="clock">0</p><div id="cart"></div></main>
  <script>
    let ticks = 0;
    setInterval(() => { document.getElementById("clock").firstChild.data = String(++ticks); }, 100);
    function cart() {
      document.getElementById("cart").innerHTML =
        '<p><b style="font-size: 24px">$12.00</b></p><p>This price was set by an algorithm using your personal data.</p>';
    }
    setTimeout(cart, 1200);
  </script></body></html>`;

/** A page that carries the notice in a closed dialog with no price, and gives it on a click. */
const DIALOG_ADDRESS = "https://dialog.example-shop.test/menu";
const DIALOG_PAGE = `<!doctype html><html lang="en"><head><title>Menu</title></head><body>
  <main><h1>Menu</h1>
  <button onclick="document.querySelector('dialog').showModal()">Pricing</button></main>
  <dialog><p>This price was set by an algorithm using your personal data.</p></dialog></body></html>`;

/** Two products on Walmart's address, in its markup, on a page that moves between them. */
const KETTLE_ADDRESS = "https://www.walmart.com/ip/Kettle/1000001";
const TOASTER_PATH = "/ip/Toaster/1000002";

/** The Walmart page: its button moves to the second product, whose price comes a second later. */
function walmartPage(price: string): string {
  return `<!doctype html><html lang="en"><head><title>Kettle</title></head><body><main>
    <h1 id="main-title">Kettle</h1><p><span itemprop="price">Now ${price}</span></p>
    <button onclick="history.pushState({}, '', '${TOASTER_PATH}');
      setTimeout(() => { document.querySelector('[itemprop=price]').textContent = '$50.00'; }, 1700)">Next</button>
  </main></body></html>`;
}

/** A shop whose checkout is a frame from another address, and the same frame in a site left out. */
const FRAMED_ADDRESS = "https://framed.example-shop.test/checkout";
const PAY_ADDRESS = "https://pay.example-payments.test/form";
const FRAMING_PAGE = `<!doctype html><html lang="en"><head><title>Checkout</title></head><body>
  <main><h1>Checkout</h1><iframe title="Payment" src="${PAY_ADDRESS}" width="600" height="400"></iframe></main></body></html>`;
const LEFT_OUT_ADDRESS = "https://www.reddit.com/r/framed";

/** A shop of components with closed shadow roots, which draw themselves two seconds late. */
const COMPONENTS_ADDRESS = "https://components.example-shop.test/basket";
const COMPONENTS_PAGE = `<!doctype html><html lang="en"><head><title>Basket</title></head><body>
  <main><shop-total></shop-total><shop-note></shop-note></main>
  <script>
    function define(name, html) {
      customElements.define(name, class extends HTMLElement {
        constructor() { super(); this.root = this.attachShadow({ mode: "closed" }); }
        connectedCallback() { this.root.innerHTML = html; window[name] = this.root; }
      });
    }
    setTimeout(() => {
      define("shop-total", '<p><b style="font-size: 24px">24,90 €</b></p>');
      define("shop-note", '<p style="font-size: 10px">Le prix a été personnalisé sur la base d’une prise de décision automatisée.</p>');
    }, 1500);
  </script></body></html>`;

/** A product whose signed-out price differs, for the "Why prices differ" button. */
const DIFFERENT_ADDRESS = "https://www.walmart.com/ip/Lamp/1000003";

/** An Amazon product that another seller has when signed out, at another price. */
const TWO_SELLERS_ADDRESS = "https://www.amazon.com/dp/B0EXAMPLE9";

/** That product's page. */
function sellerPage(price: string, seller: string): string {
  return `<!doctype html><html lang="en"><head><title>Earbuds</title></head><body><main>
    <h1 id="productTitle">Earbuds</h1>
    <div id="corePriceDisplay_desktop_feature_div"><span class="a-price priceToPay"><span class="a-offscreen">${price}</span></span></div>
    <div id="merchantInfoFeature_feature_div"><span class="offer-display-feature-text-message">${seller}</span></div>
  </main></body></html>`;
}

let context: BrowserContext;
let extensionId: string;

beforeAll(async () => {
  context = await chromium.launchPersistentContext(
    mkdtempSync(join(tmpdir(), "your-price-profile-")),
    {
      channel: "chromium",
      locale: "en-US",
      args: [
        `--disable-extensions-except=${BUILT_EXTENSION_FOLDER}`,
        `--load-extension=${BUILT_EXTENSION_FOLDER}`,
      ],
    },
  );
  const serve = (address: string, body: string): Promise<unknown> =>
    context.route(address, (route) =>
      route.fulfill({ contentType: "text/html; charset=utf-8", body }),
    );
  await serve(ORDER_ADDRESS, ORDER_PAGE);
  await serve(BUSY_ADDRESS, BUSY_PAGE);
  await serve(DIALOG_ADDRESS, DIALOG_PAGE);
  await serve(FRAMED_ADDRESS, FRAMING_PAGE);
  await serve(LEFT_OUT_ADDRESS, FRAMING_PAGE);
  await serve(PAY_ADDRESS, ORDER_PAGE);
  await serve(COMPONENTS_ADDRESS, COMPONENTS_PAGE);
  await serve(KETTLE_ADDRESS, walmartPage("$20.00"));
  await serve(`https://www.walmart.com${TOASTER_PATH}`, walmartPage("$50.00"));
  await context.route(DIFFERENT_ADDRESS, async (route) => {
    const signedIn = ((await route.request().allHeaders()).cookie ?? "").includes("session=");
    await route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: walmartPage(signedIn ? "$1043.99" : "$999.00"),
    });
  });
  await context.route(TWO_SELLERS_ADDRESS, async (route) => {
    const signedIn = ((await route.request().allHeaders()).cookie ?? "").includes("session=");
    await route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: signedIn ? sellerPage("$60.00", "Woot") : sellerPage("$50.00", "6ave"),
    });
  });
  await context.addCookies([
    { name: "session", value: "made-up", domain: ".amazon.com", path: "/", secure: true },
    { name: "session", value: "made-up", domain: ".walmart.com", path: "/", secure: true },
  ]);
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  extensionId = new URL(worker.url()).host;
  await worker.evaluate(() => chrome.storage.local.set({ yourPriceCheckOn: true }));
});

afterAll(async () => {
  await context.close();
});

/** Open an address in a new tab. */
async function open(address: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto(address);
  return page;
}

/** Fold a locator's words. */
async function wordsOf(page: Page, selector: string): Promise<string> {
  return ((await page.locator(selector).first().textContent()) ?? "").replace(/\s+/g, " ").trim();
}

/** The accessibility violations axe finds on a page, in light and in dark. */
async function axeViolations(page: Page): Promise<string[]> {
  const violations: string[] = [];
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"])
      .analyze();
    violations.push(...results.violations.map((violation) => `${colorScheme}: ${violation.id}`));
  }
  return violations;
}

/** The line Your Price draws. */
const LINE = "your-price-line .line";

describe("Your Price on pages that misbehave", () => {
  it("finds a late notice on a page that never stops changing, and shows it there", async () => {
    const page = await open(BUSY_ADDRESS);
    const line = page.locator(LINE);
    await line.waitFor({ state: "visible", timeout: 6000 });
    // The shop draws its cart again: the line comes back, once.
    await page.evaluate("cart()");
    await page.waitForTimeout(2800);
    expect(await line.count()).toBe(1);
    // The notice goes, and the line with it.
    await page.evaluate("document.getElementById('cart').textContent = ''");
    await expect.poll(() => line.count(), { timeout: 6000 }).toBe(0);
    await page.close();
  });

  it("says nothing of a notice the page hasn't given, until it is on screen", async () => {
    const page = await open(DIALOG_ADDRESS);
    await page.waitForTimeout(1500);
    const banner = page.locator("your-price-banner .banner");
    expect(await banner.count()).toBe(0);
    await page.locator("button", { hasText: "Pricing" }).click();
    await banner.waitFor({ timeout: 5000 });
    // Closed, it stays closed, though the page draws its notice again.
    await page.locator("your-price-banner button", { hasText: "×" }).click();
    await page.evaluate("document.querySelector('dialog p').outerHTML += ' '");
    await page.waitForTimeout(1500);
    expect(await banner.count()).toBe(0);
    await page.close();
  });

  it("reads the next page of a shop that swaps the whole body", async () => {
    const page = await open("https://busy.example-shop.test/cart");
    await page.evaluate(() => {
      const body = document.createElement("body");
      body.innerHTML =
        '<div><b>$7.00</b><p id="next">This price was set by an algorithm using your personal data.</p></div>';
      setTimeout(() => document.body.replaceWith(body), 3000);
    });
    await page.locator("#next").waitFor({ timeout: 6000 });
    await page.locator(LINE).waitFor({ timeout: 6000 });
    expect(await page.locator(LINE).count()).toBe(1);
    await page.close();
  });

  it("lists every site when several tabs load at once", async () => {
    const hosts = ["one", "two", "three", "four", "five"].map((name) => `${name}.many-shops.test`);
    await context.route("https://*.many-shops.test/**", (route) =>
      route.fulfill({ contentType: "text/html; charset=utf-8", body: ORDER_PAGE }),
    );
    const pages = await Promise.all(hosts.map((host) => open(`https://${host}/`)));
    await Promise.all(pages.map((page) => page.locator(LINE).waitFor({ timeout: 10_000 })));
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    const showAll = popup.locator("#show-all");
    await showAll.click();
    const names = await popup.locator(".site-name").allTextContents();
    expect(names).toEqual(expect.arrayContaining(hosts));
    expect(await showAll.isVisible()).toBe(false);
    await Promise.all([...pages, popup].map((page) => page.close()));
  });

  it("finds a notice in a checkout's frame, and lists and turns off the shop, not the frame", async () => {
    const page = await open(FRAMED_ADDRESS);
    const frame = page.frameLocator("iframe");
    await frame.locator(LINE).waitFor({ timeout: 6000 });
    const popup = await context.newPage();
    await popup.addInitScript(() => {
      const query = chrome.tabs.query.bind(chrome.tabs);
      const queryShop = async (): Promise<chrome.tabs.Tab[]> => {
        for (const tab of await query({})) {
          const status = await chrome.tabs
            .sendMessage(tab.id ?? 0, { type: "page-status" }, { frameId: 0 })
            .catch(() => null);
          if (status?.host === "framed.example-shop.test") {
            return [tab];
          }
        }
        return [];
      };
      Object.assign(chrome.tabs, { query: queryShop });
    });
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect
      .poll(() => wordsOf(popup, "#page-text"))
      .toBe("This page says a price was set for you, in small print.");
    const names = await popup.locator(".site-name").allTextContents();
    expect(names).toContain("framed.example-shop.test");
    expect(names).not.toContain("pay.example-payments.test");
    await popup.locator("#site-switch").click();
    await expect.poll(() => frame.locator(LINE).count()).toBe(0);
    await popup.locator("#site-switch").click();
    await frame.locator(LINE).waitFor({ timeout: 5000 });
    await popup.close();
    await page.close();
  });

  it("stays out of a frame in a site the manifest leaves out", async () => {
    const page = await open(LEFT_OUT_ADDRESS);
    await page.waitForTimeout(2500);
    expect(await page.frameLocator("iframe").locator(LINE).count()).toBe(0);
    await page.close();
  });

  it("finds a French notice in closed components that draw themselves late", async () => {
    const page = await open(COMPONENTS_ADDRESS);
    /** The line's words in the total's closed shadow root, which only the page's script can reach. */
    const lineWords = (): Promise<string | null> =>
      page.evaluate(() => {
        const root = (window as unknown as Record<string, ShadowRoot | undefined>)["shop-total"];
        return root?.querySelector("your-price-line")?.shadowRoot?.textContent ?? null;
      });
    await expect
      .poll(lineWords, { timeout: 8000 })
      .toContain("The shop says this price was personalized by an automated decision.");
    // The notice goes from its component, and the line with it.
    await page.evaluate(() => {
      const root = (window as unknown as Record<string, ShadowRoot>)["shop-note"];
      root?.replaceChildren();
    });
    await expect.poll(lineWords, { timeout: 5000 }).toBeNull();
    await page.close();
  });

  it("never compares one product's price with another's when the shop changes product", async () => {
    const page = await open(KETTLE_ADDRESS);
    const line = page.locator(LINE);
    await line.waitFor({ timeout: 20_000 });
    expect(await wordsOf(page, "your-price-line .headline")).toBe("Same price signed out.");
    await page.locator("button", { hasText: "Next" }).click();
    // For a moment the page shows the kettle's $20.00 at the $50.00 toaster's address.
    await page.waitForTimeout(6500);
    expect(await line.count()).toBe(0);
    await page.close();
  });

  it("says nothing of two sellers' prices, and why in the popup", async () => {
    const page = await open(TWO_SELLERS_ADDRESS);
    const popup = await context.newPage();
    await page.bringToFront();
    await expect
      .poll(
        async () => {
          await popup.goto(`chrome-extension://${extensionId}/popup.html`);
          await popup.waitForTimeout(200);
          return wordsOf(popup, "#last-check");
        },
        { timeout: 15_000, interval: 700 },
      )
      .toBe("Last check, Amazon: another seller’s price shows signed out, so nothing compared.");
    expect(await page.locator(LINE).count()).toBe(0);
    await popup.close();
    await page.close();
  });

  it("opens Why prices differ, which a page's own link can't", async () => {
    const page = await open(DIFFERENT_ADDRESS);
    const why = page.locator("your-price-line button", { hasText: "Why prices differ" });
    await why.waitFor({ timeout: 20_000 });
    expect(await wordsOf(page, "your-price-line .headline")).toBe(
      "Signed out, this shows $999.00. You see $1,043.99.",
    );
    // A press from the page's own script does nothing.
    const tabsBefore = context.pages().length;
    await why.evaluate((button) => (button as HTMLButtonElement).click());
    await page.waitForTimeout(500);
    expect(context.pages().length).toBe(tabsBefore);
    const [opened] = await Promise.all([context.waitForEvent("page"), why.click()]);
    await opened.waitForLoadState();
    expect(opened.url()).toBe(`chrome-extension://${extensionId}/welcome.html#why-prices-differ`);
    expect(await opened.title()).toBe("Welcome to Your Price");
    await opened.close();
    await page.close();
  });
});

describe("the site's own switch", () => {
  it("turns a site off from its line, and undoes it from the keyboard", async () => {
    const page = await open(ORDER_ADDRESS);
    await page.locator("your-price-line button", { hasText: "Turn off here" }).click();
    await expect.poll(() => wordsOf(page, LINE)).toBe("Your Price Off on this site. Undo");
    await page.keyboard.press("Enter"); // Focus moved to Undo.
    await expect.poll(() => wordsOf(page, LINE)).toContain("Turn off here");
    expect(await page.locator(LINE).count()).toBe(1);
    await page.close();
  });

  it("turns a site off and on from the popup, for good", async () => {
    const page = await open(ORDER_ADDRESS);
    const line = page.locator(LINE);
    await line.waitFor({ timeout: 6000 });
    // The popup, opened as a page of its own, is told that the shop's tab is the one in front.
    const popup = await context.newPage();
    await popup.addInitScript(() => {
      const query = chrome.tabs.query.bind(chrome.tabs);
      const queryShop = async (): Promise<chrome.tabs.Tab[]> => {
        const shopTabs: chrome.tabs.Tab[] = [];
        for (const tab of await query({})) {
          const status = await chrome.tabs
            .sendMessage(tab.id ?? 0, { type: "page-status" })
            .catch(() => null);
          if (status?.host === "order.example-shop.test") {
            shopTabs.push(tab);
          }
        }
        return shopTabs;
      };
      Object.assign(chrome.tabs, { query: queryShop });
    });
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect
      .poll(() => wordsOf(popup, "#page-text"))
      .toBe("This page says a price was set for you, in small print.");
    expect(await wordsOf(popup, "#site-label")).toBe("On order.example-shop.test");
    expect(await axeViolations(popup)).toEqual([]);
    await popup.locator("#site-switch").click();
    await expect.poll(() => wordsOf(popup, "#page-text")).toBe("Off on this site.");
    await expect.poll(() => line.count()).toBe(0);
    await page.reload();
    await page.waitForTimeout(1500);
    expect(await line.count()).toBe(0);
    await popup.locator("#site-switch").click();
    await line.waitFor({ timeout: 5000 });
    await popup.close();
    await page.close();
  });

  it("says so in the popup where Your Price doesn't run", async () => {
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect
      .poll(() => wordsOf(popup, "#page-text"))
      .toBe("Nothing to read here. On a shop, reload the page.");
    expect(await popup.locator("#site-row").isVisible()).toBe(false);
    await popup.close();
  });
});
