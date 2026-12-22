/**
 * The messages between Your Price's parts: the content script asks the service worker for a
 * signed-out page, to open "Why prices differ" or to add its site to the list, and the popup asks the content script about its
 * page.
 */
import type { Wording } from "./disclosure.ts";
import type { Placement } from "./sites.ts";

/** Ask for a product page loaded without cookies. */
export interface SignedOutRequest {
  readonly type: "signed-out-page";
  /** The product page's address, without its query: the sender's own page. */
  readonly address: string;
}

/** The signed-out page's HTML, or why there is none. */
export type SignedOutReply =
  | { readonly ok: true; readonly html: string }
  | { readonly ok: false; readonly reason: "no-access" | "refused" | "unreadable" | "failed" };

/** Ask for "Why prices differ" in a new tab, which a page's own link can't open. */
export interface WhyRequest {
  readonly type: "open-why";
}

/**
 * Add the sender's site to the list. The service worker keeps the list, one at a time: tabs that
 * write it themselves at the same moment lose each other's sites.
 */
export interface NoticeSeen {
  readonly type: "notice-seen";
  readonly wording: Wording;
  readonly placement: Placement;
  /** The host of the site the page is part of: the outermost page's, when the notice is in a frame. */
  readonly siteHost: string;
}

/** The popup asks about the page, and may turn its site off or on first. */
export interface PageRequest {
  readonly type: "page-status";
  readonly turnSite?: "off" | "on";
}

/** The popup asks the page's frames for a notice. Only a frame that shows one answers, with its place. */
export interface FrameRequest {
  readonly type: "frame-notice";
}

/** What the page says of itself to the popup. */
export interface PageStatus {
  readonly host: string;
  readonly siteOff: boolean;
  /** Where the page's notice is, or null when it has none. */
  readonly notice: Placement | null;
}
