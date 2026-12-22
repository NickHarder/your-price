/**
 * The words Your Price puts on a page and in its popup. Pure, so every sentence is tested.
 *
 * The words never say "you're paying more": a different signed-out price has ordinary causes too
 * (a delivery address, a membership price, a sale that just ended), so they say what each page
 * showed and link to why prices differ.
 */
import { type Comparison, dollarsOf } from "./comparison.ts";
import type { Wording } from "./disclosure.ts";
import type { PageStatus } from "./messages.ts";
import type { Shop } from "./product-page.ts";
import { type Placement, type SiteRecord, siteNameOf } from "./sites.ts";

/** A line under a price. */
export interface LineView {
  /** "loud" stands out; "quiet" is a grey line. */
  readonly tone: "loud" | "quiet";
  readonly headline: string;
  readonly detail: string | null;
}

/** What the notice said, in a sentence. */
const HEADLINES: Readonly<Record<Wording, string>> = {
  "new-york": "This price was set by an algorithm using your personal data.",
  connecticut: "This price was increased using your personal data.",
  similar: "The shop says this price was set using your personal data.",
  automated: "The shop says this price was personalized by an automated decision.",
};

/** Where the shop put its notice, in a sentence. */
const PLACEMENT_DETAILS: Readonly<Record<Placement, string>> = {
  "near-price": "The shop says so next to the price.",
  "small-print": "The shop says so in small print.",
  elsewhere: "The shop says so further down the page.",
  hidden: "The shop’s own notice is on this page, out of sight.",
};

/**
 * The line for a pricing notice.
 *
 * @param wording - Which wording the shop used.
 * @param placement - Where it put it.
 * @returns The line.
 */
export function noticeLine(wording: Wording, placement: Placement): LineView {
  return {
    tone: placement === "near-price" ? "quiet" : "loud",
    headline: HEADLINES[wording],
    detail: PLACEMENT_DETAILS[placement],
  };
}

/**
 * The banner's words, when the notice has no price near it.
 *
 * @param wording - Which wording the shop used.
 * @returns The banner's sentence.
 */
export function bannerText(wording: Wording): string {
  if (wording === "automated") {
    return "This page says a price here was personalized by an automated decision.";
  }
  return wording === "connecticut"
    ? "This page says a price here was increased using your personal data."
    : "This page says a price here was set using your personal data.";
}

/**
 * The line for a signed-out check, or null when there is nothing to say.
 *
 * @param comparison - What the check concluded.
 * @returns The line, or null.
 */
export function checkLine(comparison: Comparison): LineView | null {
  if (comparison.kind === "same") {
    return { tone: "quiet", headline: "Same price signed out.", detail: null };
  }
  if (comparison.kind !== "different") {
    return null;
  }
  return {
    tone: "loud",
    headline: `Signed out, this shows ${dollarsOf(comparison.signedOutCents)}. You see ${dollarsOf(comparison.yourCents)}.`,
    detail: "A delivery address or member price can do this.",
  };
}

/** How a shop is named in a sentence. */
export const SHOP_NAMES: Readonly<Record<Shop, string>> = {
  amazon: "Amazon",
  walmart: "Walmart",
};

/** How the last signed-out check went, as the popup keeps it. */
export type CheckOutcome =
  | "same"
  | "close"
  | "different"
  | "unreadable"
  | "failed"
  | "seller"
  | "sellers"
  | "currency";

/**
 * The popup's sentence on the last signed-out check.
 *
 * @param shop - The shop it checked.
 * @param outcome - How it went.
 * @returns The sentence.
 */
export function lastCheckText(shop: Shop, outcome: CheckOutcome): string {
  const shopName = SHOP_NAMES[shop];
  switch (outcome) {
    case "same":
      return `Last check, ${shopName}: same price signed out.`;
    case "close":
      return `Last check, ${shopName}: within a dollar or 2%, so nothing shown.`;
    case "different":
      return `Last check, ${shopName}: a different price signed out.`;
    case "unreadable":
      return `Last check, ${shopName}: the signed-out page wasn’t a product page, so nothing shown.`;
    case "seller":
      return `Last check, ${shopName}: this link picks one seller, so nothing compared.`;
    case "sellers":
      return `Last check, ${shopName}: another seller’s price shows signed out, so nothing compared.`;
    case "currency":
      return `Last check, ${shopName}: your price isn’t in US dollars, so nothing compared.`;
    case "failed":
      return `Last check, ${shopName}: couldn’t load the signed-out page.`;
  }
}

/** Where a notice was, as the popup's list says it. */
const PLACEMENT_SHORT: Readonly<Record<Placement, string>> = {
  "near-price": "next to the price",
  "small-print": "in small print",
  elsewhere: "away from the price",
  hidden: "out of sight",
};

/** One site in the popup's list. */
export interface SiteLine {
  readonly name: string;
  readonly detail: string;
}

/**
 * One site, as the popup lists it: "uber.com" and "Dec 19 · in small print".
 *
 * @param site - The site.
 * @returns Its line.
 */
export function siteLine(site: SiteRecord): SiteLine {
  const date = new Date(site.lastSeen).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  const times = site.timesSeen === 1 ? "" : ` · ${site.timesSeen} times`;
  return {
    name: siteNameOf(site.host),
    detail: `${date} · ${PLACEMENT_SHORT[site.placement]}${times}`,
  };
}

/**
 * The popup's sentence above the list.
 *
 * @param siteCount - How many sites showed the notice.
 * @returns The sentence.
 */
export function sitesSummary(siteCount: number): string {
  if (siteCount === 0) {
    return "None yet. New York and the EU make shops say so.";
  }
  return siteCount === 1
    ? "1 site said it set a price for you."
    : `${siteCount} sites said they set a price for you.`;
}

/** What the popup says of the page it was opened on. */
export interface PageView {
  readonly text: string;
  /** The site's switch, or null where Your Price doesn't run. */
  readonly site: { readonly label: string; readonly isOn: boolean } | null;
}

/** Where a notice is on the page the popup was opened on. */
const PAGE_NOTICE: Readonly<Record<Placement, string>> = {
  "near-price": "This page says a price was set for you, next to the price.",
  "small-print": "This page says a price was set for you, in small print.",
  elsewhere: "This page says a price was set for you, away from the price.",
  hidden: "This page holds a pricing notice, out of sight.",
};

/**
 * The popup's words on the page it was opened on.
 *
 * @param status - What the page said, or null when Your Price doesn't run there.
 * @returns The words and the site's switch.
 */
export function pageView(status: PageStatus | null): PageView {
  if (status === null) {
    return { text: "Nothing to read here. On a shop, reload the page.", site: null };
  }
  const site = { label: `On ${siteNameOf(status.host)}`, isOn: !status.siteOff };
  if (status.siteOff) {
    return { text: "Off on this site.", site };
  }
  return {
    text:
      status.notice === null
        ? "No pricing notice on this page. Not every shop has to give one."
        : PAGE_NOTICE[status.notice],
    site,
  };
}
