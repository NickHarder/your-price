/**
 * The service worker. It opens the welcome page once, on install; lets the content script use the
 * session's memory; and, for the signed-out check, loads a product page again without cookies.
 *
 * That load is the only request Your Price makes. It goes to the shop the page came from, for the
 * address of the page the content script is on, with no cookies and nothing from the page, and
 * only while Chrome has given the extension access to that shop (an optional permission the popup
 * asks for when the check is turned on).
 */
import type { SignedOutReply, SignedOutRequest } from "./messages.ts";
import { readableProductAddress } from "./signed-out-address.ts";

/** The largest page read, in characters; a bigger answer isn't a product page. */
const LARGEST_PAGE_CHARACTERS = 6_000_000;

/** How long a signed-out load may take. */
const LOAD_TIMEOUT_MILLISECONDS = 15_000;

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") {
    void chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") });
  }
});

// The content script keeps "Hide here" and the signed-out results in the session's memory.
void chrome.storage.session.setAccessLevel({ accessLevel: "TRUSTED_AND_UNTRUSTED_CONTEXTS" });

/** Load a product page without cookies. */
async function loadSignedOut(address: string): Promise<SignedOutReply> {
  const hasAccess = await chrome.permissions.contains({
    origins: [`${new URL(address).origin}/*`],
  });
  if (!hasAccess) {
    return { ok: false, reason: "no-access" };
  }
  let response: Response;
  try {
    response = await fetch(address, {
      credentials: "omit",
      cache: "no-store",
      redirect: "follow",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(LOAD_TIMEOUT_MILLISECONDS),
    });
  } catch {
    return { ok: false, reason: "failed" };
  }
  if (!response.ok) {
    return {
      ok: false,
      reason: response.status === 403 || response.status === 503 ? "refused" : "failed",
    };
  }
  if (!(response.headers.get("content-type") ?? "").includes("text/html")) {
    return { ok: false, reason: "unreadable" };
  }
  const html = await response.text();
  return html.length > LARGEST_PAGE_CHARACTERS
    ? { ok: false, reason: "unreadable" }
    : { ok: true, html };
}

chrome.runtime.onMessage.addListener((message: unknown, sender, reply) => {
  const request = message as Partial<SignedOutRequest> | null;
  if (request?.type !== "signed-out-page" || typeof request.address !== "string") {
    return false;
  }
  const address = readableProductAddress(request.address, sender.tab?.url);
  if (address === null) {
    reply({ ok: false, reason: "unreadable" } satisfies SignedOutReply);
    return false;
  }
  void loadSignedOut(address).then(reply);
  return true;
});
