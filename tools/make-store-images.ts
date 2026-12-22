/**
 * Draw the Chrome Web Store images into `store/images/` from the real, built extension, in the
 * family's shared frames (`tools/store-frames.ts`, the same file in every extension of the family)
 * and in the brand guide's order: (1) the effect, the line under a checkout's total; (2) the total
 * without and with Your Price; (3) the popup's list of sites; (4) control, the signed-out check on
 * a product page; (5) privacy, in four facts. Then the 440x280 small promo tile and the 1400x560
 * marquee tile. The pages are `store/demo-shop.html` and `store/demo-product.html`, made up, with
 * no real site's name or look.
 *
 * Run after `npm run build`: `node tools/make-store-images.ts` (needs Playwright's Chromium).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { chromium, type Page } from "playwright";

import { takeShots } from "./promo-shots.ts";

import {
  beforeAfterPictures,
  cardPicture,
  type FamilyMember,
  familyFontFaceCss,
  marqueeTilePage,
  marqueeTileSizeInPixels,
  pictureAreaHeightInPixels,
  privacyFactsPicture,
  screenshotPage,
  screenshotSizeInPixels,
  smallTilePage,
  smallTileSizeInPixels,
} from "./store-frames.ts";

/** The repository's root, one folder above this tool. */
const REPOSITORY_ROOT = join(import.meta.dirname, "..");

/** Where the images go. */
const STORE_IMAGES_FOLDER = join(REPOSITORY_ROOT, "store", "images");

/** Your Price's deep accent, as in `src/icons/icon.svg`. */
const ACCENT_COLOR = "#a1122e";

/** A PNG as a data address. */
function dataAddressOf(png: Buffer): string {
  return `data:image/png;base64,${png.toString("base64")}`;
}

/** Draw one page of HTML at a size and return it as a PNG, once its pinned font has loaded. */
async function drawImage(
  page: Page,
  size: { width: number; height: number },
  pageHtml: string,
): Promise<Buffer> {
  await page.setViewportSize(size);
  await page.setContent(pageHtml);
  await page.evaluate(() => document.fonts.ready);
  return page.screenshot();
}

/** Write one image into `store/images/`. */
function writeStoreImage(fileName: string, image: Buffer): void {
  writeFileSync(join(STORE_IMAGES_FOLDER, fileName), image);
  console.log(`store/images/${fileName}`);
}

/** Draw every store image. */
async function main(): Promise<void> {
  mkdirSync(STORE_IMAGES_FOLDER, { recursive: true });
  const shots = await takeShots();
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  const iconSvg = readFileSync(join(REPOSITORY_ROOT, "src/icons/icon.svg"), "utf8");
  const yourPrice: FamilyMember = {
    name: "Your Price",
    deepAccent: ACCENT_COLOR,
    iconDataUrl: `data:image/svg+xml;base64,${Buffer.from(iconSvg).toString("base64")}`,
  };
  const fontFaceCss = familyFontFaceCss(REPOSITORY_ROOT);
  const screenshot = (
    headline: string,
    subline: string | null,
    pictureHtml: string,
  ): Promise<Buffer> =>
    drawImage(
      page,
      screenshotSizeInPixels,
      screenshotPage(fontFaceCss, headline, subline, pictureHtml),
    );
  try {
    writeStoreImage(
      "screenshot-1-effect.png",
      await screenshot(
        "See when a price is about you.",
        "Your Price brings the shop’s small-print notice to the price.",
        cardPicture(dataAddressOf(shots.totalAfter), 1040, pictureAreaHeightInPixels.withSubline),
      ),
    );
    writeStoreImage(
      "screenshot-2-before-after.png",
      await screenshot(
        "Out of the small print.",
        "The notice New York requires, moved next to the price.",
        beforeAfterPictures(
          yourPrice,
          dataAddressOf(shots.totalBefore),
          dataAddressOf(shots.totalAfter),
          pictureAreaHeightInPixels.withSubline,
        ),
      ),
    );
    writeStoreImage(
      "screenshot-3-popup.png",
      await screenshot(
        "See which sites priced you.",
        "A list kept in your browser, with where each site put its notice.",
        cardPicture(dataAddressOf(shots.popupSites), 800, pictureAreaHeightInPixels.withSubline),
      ),
    );
    writeStoreImage(
      "screenshot-4-control.png",
      await screenshot(
        "Check the signed-out price.",
        "On Amazon and Walmart, when you turn it on.",
        cardPicture(
          dataAddressOf(shots.productWithCheck),
          1000,
          pictureAreaHeightInPixels.withSubline,
        ),
      ),
    );
    writeStoreImage(
      "screenshot-5-privacy.png",
      await screenshot(
        "Nothing about you leaves your browser.",
        "The signed-out check is the only request it makes.",
        privacyFactsPicture(yourPrice, [
          "No account and no analytics.",
          "Your list of sites stays in your browser.",
          "The signed-out check is off by default.",
          "It carries no cookies.",
        ]),
      ),
    );
    writeStoreImage(
      "promo-tile-440x280.png",
      await drawImage(page, smallTileSizeInPixels, smallTilePage(fontFaceCss, yourPrice)),
    );
    writeStoreImage(
      "marquee-tile-1400x560.png",
      await drawImage(
        page,
        marqueeTileSizeInPixels,
        marqueeTilePage(
          fontFaceCss,
          yourPrice,
          cardPicture(dataAddressOf(shots.totalAfter), 700, 440),
        ),
      ),
    );
  } finally {
    await browser.close();
  }
}

await main();
