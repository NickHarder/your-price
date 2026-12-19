/**
 * Which address the service worker may load signed out: a product page of a shop the check
 * covers, on the same shop and product as the tab that asked. So a page can't use Your Price to
 * load anything else. Pure.
 */
import { readProductAddress } from "./product-page.ts";

/**
 * The address to load, or null when the request isn't for the asking tab's own product page.
 *
 * @param requested - The address the content script asked for.
 * @param tabAddress - The address of the tab it runs in.
 * @returns The address without its query or fragment, or null.
 */
export function readableProductAddress(
  requested: string,
  tabAddress: string | undefined,
): string | null {
  if (tabAddress === undefined) {
    return null;
  }
  const wanted = readProductAddress(requested);
  const tab = readProductAddress(tabAddress);
  if (wanted === null || tab === null) {
    return null;
  }
  if (
    wanted.shop !== tab.shop ||
    wanted.productId !== tab.productId ||
    wanted.origin !== tab.origin
  ) {
    return null;
  }
  return wanted.address;
}
