/**
 * The signed-out price check's rule: when two prices are different enough to say so. Pure.
 *
 * A difference is shown only when it is at least a dollar and at least 2% of your price, and only
 * when a second signed-out load gives the same price as the first, so a price that changed between
 * loads, or a page that answered differently once, says nothing.
 */

/** The smallest difference worth showing, in cents. */
export const SMALLEST_DIFFERENCE_CENTS = 100;

/** The smallest difference worth showing, as a share of your price. */
export const SMALLEST_DIFFERENCE_SHARE = 0.02;

/** What a comparison concluded. */
export type Comparison =
  /** No price to compare: either page gave none, or the second load disagreed with the first. */
  | { readonly kind: "unknown" }
  /** The same price, to the cent. */
  | { readonly kind: "same"; readonly cents: number }
  /** A difference too small to be worth a line. */
  | { readonly kind: "close" }
  /** A difference worth showing, which needs a second signed-out load to confirm it. */
  | { readonly kind: "confirm" }
  /** A confirmed difference. */
  | { readonly kind: "different"; readonly yourCents: number; readonly signedOutCents: number };

/** Whether a difference between two prices is big enough to show. */
function isWorthShowing(yourCents: number, signedOutCents: number): boolean {
  const differenceCents = Math.abs(signedOutCents - yourCents);
  return (
    differenceCents >= SMALLEST_DIFFERENCE_CENTS &&
    differenceCents >= yourCents * SMALLEST_DIFFERENCE_SHARE
  );
}

/**
 * Compare your price with what signed-out loads of the same product showed.
 *
 * @param yourCents - The price on your page, or null when it has none.
 * @param signedOutCents - The prices from signed-out loads so far, in order: one or two.
 * @returns What can be said.
 */
export function comparePrices(
  yourCents: number | null,
  signedOutCents: readonly (number | null)[],
): Comparison {
  const [first, second] = signedOutCents;
  if (yourCents === null || yourCents <= 0 || first === null || first === undefined) {
    return { kind: "unknown" };
  }
  if (first === yourCents) {
    return { kind: "same", cents: yourCents };
  }
  if (!isWorthShowing(yourCents, first)) {
    return { kind: "close" };
  }
  if (second === undefined) {
    return { kind: "confirm" };
  }
  if (second !== first) {
    return { kind: "unknown" };
  }
  return { kind: "different", yourCents, signedOutCents: first };
}

/**
 * Write cents as dollars, the way a US shop does: "$41.99", "$1,299.00".
 *
 * @param cents - A price in cents.
 * @returns The price in dollars.
 */
export function dollarsOf(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
