/**
 * The one message the content script sends the service worker, and its reply: the signed-out copy
 * of a product page.
 */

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
