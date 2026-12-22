/**
 * The pictures Your Price's store images and promo videos are made of, taken from the real, built
 * extension in Chromium on two made-up pages (no real site's name or look): a delivery checkout,
 * `store/demo-shop.html`, with the pricing notice in 9-pixel print, and a product page,
 * `store/demo-product.html`, served at a product address of one of the shops the signed-out check
 * covers, priced one way with cookies and another without. The check needs the shops' optional
 * permission, which a script can't grant through Chrome's prompt, so the shots use a copy of
 * `dist/` with the shops granted in its manifest, as the end-to-end test does.
 *
 * Each picture is cropped to the part it is about, so its words read at the store's half size.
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
const PRODUCT_ADDRESS = "https://www.amazon.com/Quietline-Headphones/dp/B0EXAMPLE1";

/** The product's price signed in, and signed out. */
const SIGNED_IN_PRICE = "89.99";
const SIGNED_OUT_PRICE = "84.99";

/** Device pixels per CSS pixel in every picture, enough for the videos' close-ups. */
export const SHOT_SCALE = 4;

/** The room left round a crop, in CSS pixels. */
const CROP_MARGIN = 16;

/** The made-up sites in the popup's list, so no real one is named. */
const LISTED_SITES = [
  { host: "ordermill.example", placement: "small-print", daysAgo: 0, timesSeen: 3 },
  { host: "gearhouse.example", placement: "hidden", daysAgo: 2, timesSeen: 1 },
  { host: "ticketbarn.example", placement: "elsewhere", daysAgo: 5, timesSeen: 2 },
] as const;

/** A box in a picture, in CSS pixels from its top left. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The foot of the made-up order in two pictures that meet: its total, and what is under it. */
export interface OrderFoot {
  readonly total: Buffer;
  readonly rest: Buffer;
  /** Where the small print is in `rest`. */
  readonly smallPrint: Box;
}

/** Your Price's line in a picture as wide as the order's. */
export interface LinePicture {
  readonly picture: Buffer;
  /** Where the bold sentence starts, below the line's name. */
  readonly sentenceTop: number;
  /** Where "using your personal data" is, line by line. */
  readonly yourData: readonly Box[];
}

/** The room kept under the bold sentence in the line's picture, in CSS pixels. */
const SENTENCE_MARGIN = 4;

/** Every picture the store images and videos use, from the extension in Chromium. */
export interface Shots {
  /** The foot of the order, from its total down, for the videos: as the shop shows it. */
  readonly orderFoot: OrderFoot;
  /** The same without the order button, for the 15-second cuts: fewer words to read. */
  readonly orderFootShort: OrderFoot;
  /** Your Price's line on that order, down to its bold sentence. */
  readonly line: LinePicture;
  /** The total and what follows it, without and with Your Price: the same crop. */
  readonly totalBefore: Buffer;
  readonly totalAfter: Buffer;
  /** The product's name and price with the signed-out line. */
  readonly productWithCheck: Buffer;
  /** The popup's list of sites. */
  readonly popupSites: Buffer;
}

/** Wait for Your Price's line on a page. */
async function lineShown(page: Page): Promise<void> {
  await page.locator("your-price-line .line").first().waitFor({ timeout: 20_000 });
  await page.waitForTimeout(200);
}

/** Take the order's foot from its page, without Your Price's line. */
async function orderFootOf(page: Page): Promise<OrderFoot> {
  const boxes = await page.evaluate(() => {
    const boxOf = (selector: string) => {
      const rect = document.querySelector(selector)?.getBoundingClientRect() ?? new DOMRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    };
    return { card: boxOf(".card"), total: boxOf(".total-row"), smallPrint: boxOf(".fine") };
  });
  const { card, total, smallPrint } = boxes;
  const top = total.y - CROP_MARGIN;
  const seam = total.y + total.height;
  const across = { x: card.x, width: card.width };
  return {
    total: await page.screenshot({ clip: { ...across, y: top, height: seam - top } }),
    rest: await page.screenshot({
      clip: { ...across, y: seam, height: card.y + card.height - seam },
    }),
    smallPrint: { ...smallPrint, x: smallPrint.x - card.x, y: smallPrint.y - seam },
  };
}

/** Take the line from the order's page, with where its sentence and its last words are. */
async function linePictureOf(page: Page): Promise<LinePicture> {
  const boxes = await page.evaluate(() => {
    const card = document.querySelector(".card")?.getBoundingClientRect();
    const seam = document.querySelector(".total-row")?.getBoundingClientRect().bottom;
    const shadow = document.querySelector("your-price-line")?.shadowRoot;
    const headline = shadow?.querySelector(".headline");
    const words = headline?.firstChild;
    const start = words?.textContent?.indexOf("using your personal data") ?? -1;
    if (!card || seam === undefined || !headline || !words || start < 0) {
      throw new Error("the demo checkout's line has no sentence");
    }
    const yourData = document.createRange();
    yourData.setStart(words, start);
    yourData.setEnd(words, start + "using your personal data".length);
    const { top, bottom } = headline.getBoundingClientRect();
    return {
      card: { x: card.x, width: card.width },
      seam,
      top,
      bottom,
      yourData: [...yourData.getClientRects()].map((rect) => ({
        x: rect.x - card.x,
        y: rect.y - seam,
        width: rect.width,
        height: rect.height,
      })),
    };
  });
  const height = boxes.bottom + SENTENCE_MARGIN - boxes.seam;
  return {
    picture: await page.screenshot({ clip: { ...boxes.card, y: boxes.seam, height } }),
    sentenceTop: boxes.top - boxes.seam,
    yourData: boxes.yourData,
  };
}

/** Take the pictures from a copy of `dist/` with the shops granted. */
export async function takeShots(): Promise<Shots> {
  const extensionFolder = mkdtempSync(join(tmpdir(), "your-price-store-"));
  cpSync(join(REPOSITORY_ROOT, "dist"), extensionFolder, { recursive: true });
  const manifestPath = join(extensionFolder, "manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
  manifest.host_permissions = manifest.optional_host_permissions;
  writeFileSync(manifestPath, JSON.stringify(manifest));
  // Opened in this copy only, so the tool can tell when a line is drawn.
  const scriptPath = join(extensionFolder, "content-script.js");
  writeFileSync(
    scriptPath,
    readFileSync(scriptPath, "utf8").replace('mode: "closed"', 'mode: "open"'),
  );
  const shopHtml = readFileSync(join(REPOSITORY_ROOT, "store/demo-shop.html"), "utf8");
  const productHtml = readFileSync(join(REPOSITORY_ROOT, "store/demo-product.html"), "utf8");
  const context = await chromium.launchPersistentContext(
    mkdtempSync(join(tmpdir(), "your-price-profile-")),
    {
      channel: "chromium",
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: SHOT_SCALE,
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

    const totalPage = await context.newPage();
    await totalPage.setViewportSize({ width: 380, height: 800 });
    await worker.evaluate(() =>
      chrome.storage.local.set({ yourPriceNoticesOn: true, yourPriceCheckOn: true }),
    );
    await totalPage.goto(SHOP_ADDRESS);
    await lineShown(totalPage);
    const crop = await totalPage.evaluate((margin) => {
      const card = document.querySelector(".card")?.getBoundingClientRect() ?? new DOMRect();
      const total = document.querySelector(".total-row")?.getBoundingClientRect() ?? card;
      const line = document.querySelector("your-price-line")?.getBoundingClientRect() ?? total;
      const y = total.y - margin / 2;
      return { x: card.x, y, width: card.width, height: line.bottom + margin - y };
    }, CROP_MARGIN);
    const totalAfter = await totalPage.screenshot({ clip: crop });
    const line = await linePictureOf(totalPage);
    await worker.evaluate(() => chrome.storage.local.set({ yourPriceNoticesOn: false }));
    await totalPage.locator("your-price-line").waitFor({ state: "detached" });
    const totalBefore = await totalPage.screenshot({ clip: crop });
    // The videos draw the card's edge themselves.
    await totalPage.addStyleTag({
      content: "body { background: #fff; } .card { border-radius: 0; box-shadow: none; }",
    });
    const orderFoot = await orderFootOf(totalPage);
    await totalPage.addStyleTag({ content: ".place { display: none; }" });
    const orderFootShort = await orderFootOf(totalPage);
    await worker.evaluate(() => chrome.storage.local.set({ yourPriceNoticesOn: true }));

    const product = await context.newPage();
    await product.setViewportSize({ width: 688, height: 620 });
    await product.goto(PRODUCT_ADDRESS);
    await lineShown(product);
    const productCrop = await product.evaluate((margin) => {
      const title = document.querySelector("#productTitle")?.getBoundingClientRect();
      const line = document.querySelector("your-price-line")?.getBoundingClientRect();
      if (!title || !line) throw new Error("the demo product page has no title or no line");
      return {
        x: title.x - margin,
        y: title.y - margin,
        width: title.width + margin * 2,
        height: line.bottom - title.y + margin * 1.9,
      };
    }, CROP_MARGIN);
    const productWithCheck = await product.screenshot({ clip: productCrop });

    const now = Date.now();
    await worker.evaluate(
      (sites) => chrome.storage.local.set({ yourPriceSites: sites }),
      LISTED_SITES.map(({ host, placement, daysAgo, timesSeen }) => ({
        host,
        placement,
        timesSeen,
        wording: "new-york",
        firstSeen: now - daysAgo * 86_400_000,
        lastSeen: now - daysAgo * 86_400_000,
      })),
    );
    const popupPage = await context.newPage();
    await popupPage.setViewportSize({ width: 320, height: 600 });
    await popupPage.goto(`chrome-extension://${extensionId}/popup.html`);
    await popupPage.locator("#sites-list li").first().waitFor();
    const popupSites = await popupPage
      .locator("section", { has: popupPage.locator("#sites-list") })
      .screenshot();
    return {
      orderFoot,
      orderFootShort,
      line,
      totalBefore,
      totalAfter,
      productWithCheck,
      popupSites,
    };
  } finally {
    await context.close();
  }
}
