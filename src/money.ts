/**
 * Telling a price from other words, in the currencies and formats shops use: "$43.99", "US$ 5",
 * "12,99 €", "£7", "CHF 20.-", "199 kr". Pure. The amount itself is only ever read in US dollars, by
 * `product-page.ts`, since the signed-out check never compares two currencies.
 */

/** Currency signs, each written before or after the amount. */
const SIGNS = "$€£¥₹₩₺₪₴₫₱฿";

/** Currency codes and short names, each written before or after the amount. */
const NAMES =
  "USD|CAD|AUD|NZD|EUR|GBP|CHF|SEK|NOK|DKK|PLN|CZK|HUF|RON|BGN|MXN|BRL|JPY|INR|kr|zł|Kč|Ft|lei";

/** An amount with its currency beside it. */
const PRICE = new RegExp(
  `[${SIGNS}]\\s?\\d|(?<!\\p{L})(?:${NAMES})\\.?\\s?\\d|\\d\\s?(?:,-|\\.-|,–)?\\s?(?:[${SIGNS}]|(?:${NAMES})(?!\\p{L}))`,
  "u",
);

/** A currency on its own, since a shop can draw the sign and the amount in two elements. */
const CURRENCY = new RegExp(`[${SIGNS}]|(?<!\\p{L})(?:${NAMES})(?!\\p{L})`, "u");

/** A dollar sign that is another country's: "C$", "CA$", "A$", "MX$". */
const OTHER_DOLLARS = /\b(?:CA?|AU?|NZ|HK|S|MX|R|NT)\$/;

/**
 * Whether some words hold a price.
 *
 * @param words - Any words.
 * @returns True when an amount stands beside a currency.
 */
export function holdsPrice(words: string): boolean {
  return PRICE.test(words);
}

/**
 * Whether some words name a currency; a quick test for one part of a price.
 *
 * @param words - Any words.
 * @returns True when a currency's sign, code or short name is there.
 */
export function namesCurrency(words: string): boolean {
  return CURRENCY.test(words);
}

/**
 * Whether some words hold a price in a currency other than US dollars.
 *
 * @param words - The words round a price.
 * @returns True for "CAD 30.00", "C$30" or "12,99 €"; false for "$30", and for no price at all.
 */
export function isOtherCurrency(words: string): boolean {
  if (OTHER_DOLLARS.test(words)) {
    return true;
  }
  return holdsPrice(words) && !/\$|\bUSD\b/.test(words);
}
