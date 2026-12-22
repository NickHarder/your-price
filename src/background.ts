/**
 * The service worker. It opens the welcome page once, on install; keeps the list of sites that
 * showed a notice; lets the content script use the session's memory; and, for the signed-out check, loads a product page again without cookies.
 *
 * That load is the only request Your Price makes. It goes to the shop the page came from, for the
 * address of the page the content script is on, with no cookies and nothing from the page, and
 * only while Chrome has given the extension access to that shop (an optional permission the popup
 * asks for when the check is turned on).
 */
import type { NoticeSeen, SignedOutReply, SignedOutRequest, WhyRequest } from "./messages.ts";
import { readProductAddress } from "./product-page.ts";
import { CHECK_KEY } from "./settings.ts";
import { readableProductAddress } from "./signed-out-address.ts";
import { SITES_KEY, sitesAfter, sitesFrom } from "./sites.ts";

/** The largest page read, in characters; a bigger answer isn't a product page. */
const LARGEST_PAGE_CHARACTERS = 6_000_000;

/** How long a signed-out load may take. */
const LOAD_TIMEOUT_MILLISECONDS = 15_000;

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") {
    void chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") });
  }
});

// The content script keeps the signed-out results in the session's memory.
void chrome.storage.session.setAccessLevel({ accessLevel: "TRUSTED_AND_UNTRUSTED_CONTEXTS" });

// Access taken back in Chrome's own settings turns the check off, so the popup and the page agree.
chrome.permissions.onRemoved.addListener(() => {
  void chrome.storage.local.set({ [CHECK_KEY]: false });
});

/** The list's last write, which the next one waits for. */
let lastListWrite: Promise<void> = Promise.resolve();

/** Add a site to the list, after any site being added now. */
function addSite(host: string, seen: NoticeSeen): void {
  lastListWrite = lastListWrite
    .then(async () => {
      const stored = await chrome.storage.local.get(SITES_KEY);
      const { wording, placement } = seen;
      await chrome.storage.local.set({
        [SITES_KEY]: sitesAfter(sitesFrom(stored[SITES_KEY]), {
          host,
          wording,
          placement,
          at: Date.now(),
        }),
      });
    })
    .catch((error: unknown) => {
      console.error("Your Price could not add a site to the list:", error);
    });
}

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
  // A shop can send a signed-out visitor to another product or its home page: not the same thing.
  if (readProductAddress(response.url)?.productId !== readProductAddress(address)?.productId) {
    return { ok: false, reason: "unreadable" };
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
  const request = message as SignedOutRequest | WhyRequest | NoticeSeen | null;
  if (request?.type === "notice-seen") {
    // Never from a private window. A page's own host is the one Chrome says the message came from;
    // a frame names the site it is in.
    const address = sender.frameId === 0 ? sender.url : `https://${request.siteHost}/`;
    if (address !== undefined && URL.canParse(address) && sender.tab?.incognito === false) {
      addSite(new URL(address).host, request);
    }
    return false;
  }
  if (request?.type === "open-why") {
    void chrome.tabs.create({
      url: chrome.runtime.getURL("welcome.html#why-prices-differ"),
      ...(sender.tab === undefined
        ? {}
        : { index: sender.tab.index + 1, openerTabId: sender.tab.id }),
    });
    return false;
  }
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
