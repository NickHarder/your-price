/**
 * The signed-out check, in the page: it reads your price, asks the service worker for the same
 * product loaded without cookies, reads that copy the same way, and says what can be said. It
 * draws nothing; the content script does.
 */
import { type Comparison, comparePrices } from "./comparison.ts";
import type { CheckOutcome } from "./line-view.ts";
import type { SignedOutReply, SignedOutRequest } from "./messages.ts";
import { isOtherCurrency } from "./money.ts";
import { isVisible } from "./page-scan.ts";
import { picksSeller, priceAnchorOf, readProductPage, type Shop } from "./product-page.ts";
import { LAST_CHECK_KEY, signedOutCacheKey } from "./session-keys.ts";

/** How long to wait between the two signed-out loads that confirm a difference. */
const CONFIRM_DELAY_MILLISECONDS = 3000;

/** How long a signed-out result is kept before a product is checked again. */
const CHECK_KEPT_MILLISECONDS = 30 * 60 * 1000;

/** A finished check: what it found, and the price to say it under. */
export interface CheckResult {
  readonly comparison: Comparison;
  readonly price: Element;
}

/** Read one key of session storage, or undefined when the extension can't reach it yet. */
async function storedSession(key: string): Promise<unknown> {
  try {
    return (await chrome.storage.session.get(key))[key];
  } catch {
    return undefined;
  }
}

/** Keep one key in the session's memory, if the extension can reach it. */
async function keepSession(key: string, value: unknown): Promise<void> {
  await chrome.storage.session.set({ [key]: value }).catch(() => undefined);
}

/** The price and seller on a signed-out copy of this product page, or why there is no price. */
async function signedOutCents(
  address: string,
): Promise<
  | { readonly cents: number; readonly seller: string | null }
  | { readonly outcome: CheckOutcome | null }
> {
  const request: SignedOutRequest = { type: "signed-out-page", address };
  let reply: SignedOutReply;
  try {
    reply = await chrome.runtime.sendMessage(request);
  } catch {
    return { outcome: "failed" };
  }
  if (!reply.ok) {
    return {
      outcome:
        reply.reason === "no-access"
          ? null
          : reply.reason === "unreadable"
            ? "unreadable"
            : "failed",
    };
  }
  const page = new DOMParser().parseFromString(reply.html, "text/html");
  const reading = readProductPage(page, address);
  // Only the price a visitor is shown is compared with the price you are shown: the page's
  // structured data can be a list price.
  return reading?.priceFrom === "page" && reading.priceCents !== null
    ? { cents: reading.priceCents, seller: reading.seller }
    : { outcome: "unreadable" };
}

/** How a comparison is told in the popup's "last check" line. */
function outcomeOf(comparison: Comparison): CheckOutcome {
  return comparison.kind === "unknown" || comparison.kind === "confirm"
    ? "unreadable"
    : comparison.kind;
}

/** Keep how the last signed-out check went, for the popup. */
function rememberCheck(shop: Shop, outcome: CheckOutcome): Promise<void> {
  return keepSession(LAST_CHECK_KEY, { shop, outcome, at: Date.now() });
}

/**
 * Check this product page's price signed out.
 *
 * Your price is read again after the signed-out loads. A shop that changes product without loading
 * a page shows the last product's price for a moment, and choosing a size changes it; if it moved,
 * nothing is said.
 *
 * @returns The result, or null when there is nothing to compare.
 */
export async function checkSignedOut(): Promise<CheckResult | null> {
  const address = location.href;
  const reading = readProductPage(document, address);
  if (reading === null) {
    return null;
  }
  const shownPrice = priceAnchorOf(document, reading.shop);
  if (reading.priceFrom !== "page") {
    // Signed out, the shop shows US dollars, and two currencies can't be compared.
    if (shownPrice !== null && isOtherCurrency(shownPrice.textContent ?? "")) {
      await rememberCheck(reading.shop, "currency");
    }
    return null;
  }
  if (shownPrice === null || !isVisible(shownPrice)) {
    return null;
  }
  if (picksSeller(address)) {
    await rememberCheck(reading.shop, "seller");
    return null;
  }
  const yourCents = reading.priceCents;
  /** This page's price now, or null once the page has moved on. */
  const unmovedPrice = (): Element | null =>
    location.href === address && readProductPage(document, address)?.priceCents === yourCents
      ? priceAnchorOf(document, reading.shop)
      : null;
  const cacheKey = signedOutCacheKey(reading.shop, reading.productId);
  const cached = (await storedSession(cacheKey)) as
    | { at: number; yourCents: number | null; comparison: Comparison }
    | undefined;
  let comparison: Comparison;
  if (
    cached !== undefined &&
    Date.now() - cached.at < CHECK_KEPT_MILLISECONDS &&
    cached.yourCents === yourCents
  ) {
    comparison = cached.comparison;
  } else {
    const first = await signedOutCents(reading.address);
    if ("outcome" in first) {
      if (first.outcome !== null) {
        await rememberCheck(reading.shop, first.outcome);
      }
      return null;
    }
    comparison = comparePrices(yourCents, [first.cents]);
    if (comparison.kind === "confirm") {
      // Amazon moves a product between sellers all day: two sellers' prices say nothing of you.
      if (reading.seller !== null && first.seller !== null && reading.seller !== first.seller) {
        await rememberCheck(reading.shop, "sellers");
        return null;
      }
      await new Promise((resolve) => setTimeout(resolve, CONFIRM_DELAY_MILLISECONDS));
      const second = await signedOutCents(reading.address);
      comparison = comparePrices(yourCents, [first.cents, "cents" in second ? second.cents : null]);
    }
    if (unmovedPrice() === null) {
      return null;
    }
    await keepSession(cacheKey, { at: Date.now(), yourCents, comparison });
    await rememberCheck(reading.shop, outcomeOf(comparison));
  }
  const price = unmovedPrice();
  return price === null ? null : { comparison, price };
}
