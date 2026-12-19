/**
 * Your Price's two switches, kept in `chrome.storage.local`: read by the content script, written
 * by the popup.
 *
 * - The notice line is on unless it was turned off.
 * - The signed-out check is off unless it was turned on, and works only while Chrome has given
 *   the extension access to the shops it checks (an optional permission, asked for when it is
 *   turned on).
 */

/** The key the notice line's switch is kept under. */
export const NOTICES_KEY = "yourPriceNoticesOn";

/** The key the signed-out check's switch is kept under. */
export const CHECK_KEY = "yourPriceCheckOn";

/** The shops the signed-out check may load, as Chrome's permission patterns. */
export const CHECK_ORIGINS = [
  "https://www.amazon.com/*",
  "https://www.walmart.com/*",
  "https://www.target.com/*",
] as const;

/**
 * Read the notice line's switch: on unless turned off.
 *
 * @param storedValue - What storage holds under `NOTICES_KEY`.
 * @returns Whether the notice line is on.
 */
export function noticesOnFrom(storedValue: unknown): boolean {
  return storedValue !== false;
}

/**
 * Read the signed-out check's switch: off unless turned on.
 *
 * @param storedValue - What storage holds under `CHECK_KEY`.
 * @returns Whether the signed-out check is on.
 */
export function checkOnFrom(storedValue: unknown): boolean {
  return storedValue === true;
}
