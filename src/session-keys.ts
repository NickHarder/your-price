/**
 * The keys Your Price keeps in `chrome.storage.session`, the browser session's memory, which the
 * service worker opens to the content script. Nothing here outlives the browser session.
 */
import type { Shop } from "./product-page.ts";

/** The sites where "Hide here" was pressed. */
export const HIDDEN_HOSTS_KEY = "yourPriceHiddenHosts";

/** How the last signed-out check went: its shop, outcome and time, for the popup. */
export const LAST_CHECK_KEY = "yourPriceLastCheck";

/**
 * The key one product's signed-out result is kept under, for 30 minutes.
 *
 * @param shop - Its shop.
 * @param productId - The shop's id for it.
 * @returns The key.
 */
export function signedOutCacheKey(shop: Shop, productId: string): string {
  return `yourPriceChecked:${shop}:${productId}`;
}
