/**
 * The pictures Your Price's store images and promo videos are made of, taken from the real, built
 * extension in Chromium on two made-up pages (no real site's name or look): a delivery checkout,
 * `store/demo-shop.html`, with the pricing notice in 9-pixel print, and a product page,
 * `store/demo-product.html`, served at a product address of one of the shops the signed-out check
 * covers, priced one way with cookies and another without. The check needs the shops' optional
 * permission, which a script can't grant through Chrome's prompt, so the shots use a copy of
 * `dist/` with the shops granted in its manifest, as the end-to-end test does.
 */
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { chromium, type Page } from "playwright";

/** The repository's root, one folder above this tool. */
const REPOSITORY_ROOT = join(import.meta.dirname, "..");

/** The made-up delivery site's checkout. */
const SHOP_ADDRESS = "https://ordermill.example/checkout";

/** The made-up product, at an address the signed-out check reads. */
const PRODUCT_ADDRESS = "https://www.amazon.com/Quietline-Wireless-Headphones/dp/B0EXAMPLE1";

/** The product's price signed in, and signed out. */
export const SIGNED_IN_PRICE = "89.99";
export const SIGNED_OUT_PRICE = "84.99";

/** Every picture the store images and videos use, from the extension in Chromium. */
export interface Shots {
  /** The checkout's order card, without Your Price. */
  readonly cardBefore: Buffer;
  /** The same card with Your Price's line under the total. */
  readonly cardAfter: Buffer;
  /** The whole checkout window with the line. */
  readonly shopWithLine: Buffer;
  /** The product page's top with the signed-out line. */
  readonly productWithCheck: Buffer;
  readonly popup: Buffer;
  readonly welcome: Buffer;
}

/** Wait for Your Price's line on a page. */
async function lineShown(page: Page): Promise<void> {
  await page.locator("your-price-line .line").first().waitFor({ timeout: 20_000 });
  await page.waitForTimeout(200);
}

/** Take the pictures from a copy of `dist/` with the shops granted. */
export async function takeShots(): Promise<Shots> {
  const extensionFolder = mkdtempSync(join(tmpdir(), "your-price-store-"));
  cpSync(join(REPOSITORY_ROOT, "dist"), extensionFolder, { recursive: true });
  const manifestPath = join(extensionFolder, "manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
  manifest.host_permissions = manifest.optional_host_permissions;
  writeFileSync(manifestPath, JSON.stringify(manifest));
  const shopHtml = readFileSync(join(REPOSITORY_ROOT, "store/demo-shop.html"), "utf8");
  const productHtml = readFileSync(join(REPOSITORY_ROOT, "store/demo-product.html"), "utf8");
  const context = await chromium.launchPersistentContext(
    mkdtempSync(join(tmpdir(), "your-price-profile-")),
    {
      channel: "chromium",
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 2,
      colorScheme: "light",
      locale: "en-US",
      args: [
        `--disable-extensions-except=${extensionFolder}`,
        `--load-extension=${extensionFolder}`,
      ],
    },
  );
  try {
    await context.route("**/*", async (route) => {
      const address = route.request().url();
      if (address === SHOP_ADDRESS) {
        return route.fulfill({ contentType: "text/html; charset=utf-8", body: shopHtml });
      }
      if (address.startsWith(PRODUCT_ADDRESS)) {
        const signedIn = ((await route.request().allHeaders()).cookie ?? "").includes(
          "session-id=",
        );
        const price = signedIn ? SIGNED_IN_PRICE : SIGNED_OUT_PRICE;
        return route.fulfill({
          contentType: "text/html; charset=utf-8",
          body: productHtml.replaceAll("$PRICE", `$${price}`),
        });
      }
      return address.startsWith("chrome-extension://") ? route.continue() : route.abort();
    });
    await context.addCookies([
      { name: "session-id", value: "made-up", domain: ".amazon.com", path: "/", secure: true },
    ]);
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    const extensionId = new URL(worker.url()).host;
    await new Promise((resolve) => setTimeout(resolve, 1000));
    for (const page of context.pages()) if (page.url().includes("welcome")) await page.close();

    const page = await context.newPage();
    await page.setViewportSize({ width: 900, height: 700 });
    // Without Your Price's line first: the notices switched off for one load.
    await worker.evaluate(() => chrome.storage.local.set({ yourPriceNoticesOn: false }));
    await page.goto(SHOP_ADDRESS);
    await page.waitForTimeout(1500);
    const card = page.locator(".card");
    const cardBefore = await card.screenshot();
    await worker.evaluate(() =>
      chrome.storage.local.set({ yourPriceNoticesOn: true, yourPriceCheckOn: true }),
    );
    await page.reload();
    await lineShown(page);
    const cardAfter = await card.screenshot();
    const shopWithLine = await page.screenshot();

    const product = await context.newPage();
    await product.setViewportSize({ width: 1060, height: 560 });
    await product.goto(PRODUCT_ADDRESS);
    await lineShown(product);
    const productWithCheck = await product.screenshot();

    const popupPage = await context.newPage();
    await popupPage.setViewportSize({ width: 320, height: 200 });
    await popupPage.goto(`chrome-extension://${extensionId}/popup.html`);
    await popupPage.locator("#sites-list li").first().waitFor();
    await popupPage.locator("#last-check").filter({ hasText: /./ }).waitFor();
    const popup = await popupPage.locator("body").screenshot();

    const welcomePage = await context.newPage();
    await welcomePage.setViewportSize({ width: 1000, height: 620 });
    await welcomePage.goto(`chrome-extension://${extensionId}/welcome.html`);
    const welcome = await welcomePage.screenshot();
    return { cardBefore, cardAfter, shopWithLine, productWithCheck, popup, welcome };
  } finally {
    await context.close();
  }
}
