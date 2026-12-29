/**
 * The list of sites that showed a pricing notice, kept in `chrome.storage.local` under one key so
 * the popup can show which shops price you with your data. Pure: the content script and the popup
 * read and write it through these functions.
 */
import type { Wording } from "./disclosure.ts";

/** Where on its page a shop put the notice. */
export type Placement = "near-price" | "small-print" | "elsewhere" | "hidden";

/** The key the list is kept under. */
export const SITES_KEY = "yourPriceSites";

/** The most sites kept; the ones seen longest ago go first. */
export const MOST_SITES_KEPT = 200;

/** One site that showed the notice. */
export interface SiteRecord {
  readonly host: string;
  readonly wording: Wording;
  /** Where the notice was, the last time it was seen. */
  readonly placement: Placement;
  readonly firstSeen: number;
  readonly lastSeen: number;
  readonly timesSeen: number;
}

/**
 * Whether a value is one of the placements.
 *
 * @param value - Value to check.
 * @returns True when the value is a valid `Placement`.
 */
export function isPlacement(value: unknown): value is Placement {
  return (
    value === "near-price" || value === "small-print" || value === "elsewhere" || value === "hidden"
  );
}

/**
 * Whether a value is one of the wordings.
 *
 * @param value - Value to check.
 * @returns True when the value is a valid `Wording`.
 */
export function isWording(value: unknown): value is Wording {
  return (
    value === "new-york" || value === "connecticut" || value === "similar" || value === "automated"
  );
}

/**
 * Verify a `notice-seen` runtime message and derive the site's host from browser-trusted sender
 * metadata rather than untrusted payload fields.
 *
 * @param message - The incoming runtime message payload.
 * @param sender - Chrome's sender metadata for the message.
 * @param runtimeId - This extension's `chrome.runtime.id`.
 * @returns The verified host, wording, and placement, or null when the message is rejected.
 */
export function verifiedNoticeSighting(
  message: unknown,
  sender: {
    readonly id?: string;
    readonly frameId?: number;
    readonly url?: string;
    readonly tab?: { readonly url?: string; readonly incognito?: boolean };
  },
  runtimeId: string,
): { readonly host: string; readonly wording: Wording; readonly placement: Placement } | null {
  if (sender.id !== runtimeId || sender.tab?.incognito !== false) {
    return null;
  }
  if (typeof message !== "object" || message === null) {
    return null;
  }
  const record = message as Record<string, unknown>;
  const { type, wording, placement } = record;
  if (type !== "notice-seen" || !isWording(wording) || !isPlacement(placement)) {
    return null;
  }
  const address = sender.frameId === 0 ? sender.url : sender.tab?.url;
  if (address === undefined || !URL.canParse(address)) {
    return null;
  }
  const parsed = new URL(address);
  if ((parsed.protocol !== "https:" && parsed.protocol !== "http:") || parsed.host === "") {
    return null;
  }
  return { host: parsed.host, wording, placement };
}

/** Read one stored record, or null when it isn't one. */
function siteRecordFrom(value: unknown): SiteRecord | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const { host, wording, placement, firstSeen, lastSeen, timesSeen } = record;
  if (
    typeof host !== "string" ||
    !isWording(wording) ||
    !isPlacement(placement) ||
    typeof firstSeen !== "number" ||
    typeof lastSeen !== "number" ||
    typeof timesSeen !== "number"
  ) {
    return null;
  }
  return { host, wording, placement, firstSeen, lastSeen, timesSeen };
}

/**
 * Read the stored list, dropping anything that isn't a record, newest first.
 *
 * @param storedValue - What storage holds under `SITES_KEY`.
 * @returns The sites.
 */
export function sitesFrom(storedValue: unknown): SiteRecord[] {
  if (!Array.isArray(storedValue)) {
    return [];
  }
  return storedValue
    .map(siteRecordFrom)
    .filter((record): record is SiteRecord => record !== null)
    .sort((left, right) => right.lastSeen - left.lastSeen);
}

/**
 * The list after a site showed the notice once more.
 *
 * @param sites - The list so far.
 * @param sighting - The site, its wording, where the notice was, and when.
 * @returns The new list, newest first, at most `MOST_SITES_KEPT` long.
 */
export function sitesAfter(
  sites: readonly SiteRecord[],
  sighting: { host: string; wording: Wording; placement: Placement; at: number },
): SiteRecord[] {
  const earlier = sites.find((site) => site.host === sighting.host);
  const updated: SiteRecord = {
    host: sighting.host,
    wording: sighting.wording,
    placement: sighting.placement,
    firstSeen: earlier?.firstSeen ?? sighting.at,
    lastSeen: sighting.at,
    timesSeen: (earlier?.timesSeen ?? 0) + 1,
  };
  return [updated, ...sites.filter((site) => site.host !== sighting.host)].slice(
    0,
    MOST_SITES_KEPT,
  );
}

/**
 * A site's name as the list shows it: its host without "www.".
 *
 * @param host - A host.
 * @returns The host, shorter.
 */
export function siteNameOf(host: string): string {
  return host.replace(/^www\./, "");
}
