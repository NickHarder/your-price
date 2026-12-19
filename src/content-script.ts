/**
 * The content script, in the top frame of every page. It does two things, each behind its own
 * switch:
 *
 * 1. It looks for a pricing notice ("This price was set by an algorithm using your personal
 *    data"), puts one line under the price it is about, or a banner when no price is near, and
 *    adds the site to the local list the popup shows. It watches what the page adds later, since
 *    checkout screens often draw the notice late.
 * 2. On Amazon, Walmart and Target product pages, when the signed-out check is on, it asks the
 *    service worker to load the same page without cookies, reads the price there the same way it
 *    reads yours, and says so under the price when they differ.
 *
 * It reads the page, adds its own lines in shadow roots, and sends nothing anywhere itself.
 */
import { type Comparison, comparePrices } from "./comparison.ts";
import { isPolicyPath } from "./disclosure.ts";
import {
  bannerText,
  type CheckOutcome,
  checkLine,
  type LineView,
  noticeLine,
} from "./line-view.ts";
import type { SignedOutReply, SignedOutRequest } from "./messages.ts";
import { blockOf, type FoundNotice, findNotice, isVisible, OWN_TAG_PREFIX } from "./page-scan.ts";
import { priceAnchorOf, readProductPage } from "./product-page.ts";
import { HIDDEN_HOSTS_KEY, LAST_CHECK_KEY, signedOutCacheKey } from "./session-keys.ts";
import { CHECK_KEY, checkOnFrom, NOTICES_KEY, noticesOnFrom } from "./settings.ts";
import { SITES_KEY, sitesAfter, sitesFrom } from "./sites.ts";

/** The line's own element name, so the page's styles never reach inside it. */
const LINE_TAG = `${OWN_TAG_PREFIX.toLowerCase()}line`;

/** The banner's own element name. */
const BANNER_TAG = `${OWN_TAG_PREFIX.toLowerCase()}banner`;

/** How long to wait after the page settles before reading it: prices are often drawn late. */
const SETTLE_MILLISECONDS = 600;

/** How long to wait after the page adds something before reading what it added. */
const MUTATION_QUIET_MILLISECONDS = 500;

/** How long to wait between the two signed-out loads that confirm a difference. */
const CONFIRM_DELAY_MILLISECONDS = 3000;

/** How long a signed-out result is kept before a product is checked again. */
const CHECK_KEPT_MILLISECONDS = 30 * 60 * 1000;

/** How often to look whether the address changed, on shops that change product without a load. */
const ADDRESS_CHECK_MILLISECONDS = 1000;

/** Where "Why prices differ" leads. */
const WHY_ADDRESS = chrome.runtime.getURL("welcome.html#why-prices-differ");

/**
 * The look of the line and the banner, in the family's tokens, Your Price's crimson its accent.
 * Light only: they sit on the shop's own page, which stays white when the computer is in dark mode.
 */
const OWN_STYLE = `
:host { all: initial; }
:host(${LINE_TAG}) { display: block; margin: 6px 0 10px; }
.line, .banner {
  --ink: #1f2430; --muted: #5b5f6b; --accent: #a1122e; --wash: #fcedef;
  font: 13px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; color: var(--muted);
}
.line { display: flex; gap: 4px 8px; align-items: baseline; flex-wrap: wrap; }
.line.loud {
  color: var(--ink); background: var(--wash); border-left: 3px solid var(--accent);
  padding: 8px 10px; border-radius: 4px; max-width: 34rem;
}
.mark { font-weight: 700; color: var(--accent); letter-spacing: 0.02em; white-space: nowrap; }
.loud .headline { font-weight: 700; color: var(--ink); }
.actions { display: flex; gap: 12px; flex-basis: 100%; }
.quiet .actions { flex-basis: auto; }
a, button.link {
  font: inherit; color: var(--accent); background: none; border: 0; padding: 0; cursor: pointer;
  text-decoration: underline; text-underline-offset: 2px;
}
a:focus-visible, button:focus-visible { outline: 3px solid var(--ink); outline-offset: 2px; border-radius: 2px; }
.banner {
  position: fixed; inset: 12px 12px auto auto; z-index: 2147483647; max-width: 26rem;
  display: flex; gap: 12px; align-items: center;
  color: var(--ink); background: #ffffff; border: 1px solid #e4ded1; border-left: 4px solid var(--accent);
  border-radius: 8px; padding: 10px 12px; box-shadow: 0 6px 24px rgb(31 36 48 / 0.18);
}
.banner p { margin: 0; flex: 1 1 auto; min-width: 0; }
button.solid {
  font: inherit; font-weight: 600; color: #ffffff; background: var(--accent); border: 0;
  border-radius: 1rem; padding: 4px 12px; cursor: pointer; white-space: nowrap;
}
button.close {
  font: 18px/1 system-ui, sans-serif; color: var(--muted); background: none; border: 0;
  padding: 2px 6px; cursor: pointer;
}
@media (prefers-reduced-motion: no-preference) {
  .banner { animation: drop-in 180ms ease-out; }
  @keyframes drop-in { from { transform: translateY(-8px); opacity: 0; } }
}
`;

/** The outline put round the shop's own notice when "Show me" is pressed. */
const SHOWN_OUTLINE = "3px solid #a1122e";

/** Whether this page's lines were hidden for the session with "Hide here". */
let hiddenHere = false;

/** The notice already handled on this page, so it is drawn and counted once. */
let handledNotice: Element | null = null;

/** Make one element of the line or banner, with its text. */
function elementOf<TagName extends keyof HTMLElementTagNameMap>(
  tagName: TagName,
  className: string,
  text: string,
): HTMLElementTagNameMap[TagName] {
  const element = document.createElement(tagName);
  element.className = className;
  element.textContent = text;
  return element;
}

/** A shadow host with the family's style in it. */
function shadowHostOf(tagName: string): { host: HTMLElement; shadow: ShadowRoot } {
  const host = document.createElement(tagName);
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = OWN_STYLE;
  shadow.append(style);
  return { host, shadow };
}

/** Remove every line and banner of one kind from the page. */
function removeOwn(kind: string): void {
  for (const element of document.querySelectorAll(`[data-your-price="${kind}"]`)) {
    element.remove();
  }
}

/** Hide every line on this site for the rest of the browser session. */
function hideHere(): void {
  hiddenHere = true;
  removeOwn("notice");
  removeOwn("check");
  removeOwn("banner");
  void storedSession(HIDDEN_HOSTS_KEY).then((stored) => {
    const hosts = Array.isArray(stored) ? stored.filter((host) => typeof host === "string") : [];
    return chrome.storage.session.set({
      [HIDDEN_HOSTS_KEY]: [...new Set([...hosts, location.host])],
    });
  });
}

/** Scroll to the shop's own notice and outline it. */
function showShopNotice(notice: Element): void {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  notice.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
  if (notice instanceof HTMLElement) {
    notice.style.outline = SHOWN_OUTLINE;
    notice.style.outlineOffset = "3px";
  }
}

/**
 * Draw a line after an anchor.
 *
 * @param kind - "notice" or "check": one of each per page.
 * @param view - The line's words.
 * @param anchor - The element it follows.
 * @param actions - Links or buttons after the words.
 */
function drawLine(
  kind: "notice" | "check",
  view: LineView,
  anchor: Element,
  actions: readonly HTMLElement[],
): void {
  removeOwn(kind);
  const { host, shadow } = shadowHostOf(LINE_TAG);
  host.dataset.yourPrice = kind;
  const line = elementOf("div", `line ${view.tone}`, "");
  line.setAttribute("role", "note");
  line.setAttribute("aria-label", "Your Price");
  // Spaces between the parts, so a screen reader and a copy read words, not "Your PriceThis".
  line.append(
    elementOf("span", "mark", "Your Price"),
    " ",
    elementOf("span", "headline", view.headline),
  );
  if (view.detail !== null) {
    line.append(" ", elementOf("span", "detail", view.detail));
  }
  const hide = elementOf("button", "link", "Hide here");
  hide.type = "button";
  hide.setAttribute("aria-label", "Hide Your Price on this site until you restart the browser");
  hide.addEventListener("click", hideHere);
  const actionRow = elementOf("span", "actions", "");
  for (const action of [...actions, hide]) {
    actionRow.append(action, " ");
  }
  line.append(" ", actionRow);
  shadow.append(line);
  // A line that follows another of ours goes after it, so the notice and the check stack.
  let after: Element = blockOf(anchor);
  while (after.nextElementSibling?.tagName === LINE_TAG.toUpperCase()) {
    after = after.nextElementSibling;
  }
  after.after(host);
}

/** Draw the banner, for a notice with no price near it. */
function drawBanner(found: FoundNotice): void {
  removeOwn("banner");
  const { host, shadow } = shadowHostOf(BANNER_TAG);
  host.dataset.yourPrice = "banner";
  const banner = elementOf("div", "banner", "");
  banner.setAttribute("role", "region");
  banner.setAttribute("aria-label", "Your Price");
  banner.append(
    elementOf("span", "mark", "Your Price"),
    elementOf("p", "", bannerText(found.match.wording)),
  );
  if (found.placement !== "hidden") {
    const show = elementOf("button", "solid", "Show me");
    show.type = "button";
    show.addEventListener("click", () => showShopNotice(found.element));
    banner.append(show);
  }
  const close = elementOf("button", "close", "×");
  close.type = "button";
  close.setAttribute("aria-label", "Close Your Price's banner");
  const closeBanner = (): void => {
    host.remove();
    document.removeEventListener("keydown", closeOnEscape, true);
  };
  const closeOnEscape = (event: KeyboardEvent): void => {
    if (event.key === "Escape" && host.isConnected) {
      closeBanner();
    }
  };
  close.addEventListener("click", closeBanner);
  document.addEventListener("keydown", closeOnEscape, true);
  banner.append(close);
  shadow.append(banner);
  document.documentElement.append(host);
}

/** Read one key of session storage, or undefined when the extension can't reach it yet. */
async function storedSession(key: string): Promise<unknown> {
  try {
    return (await chrome.storage.session.get(key))[key];
  } catch {
    return undefined;
  }
}

/** Show a notice the page holds, and add the site to the list. */
async function handleNotice(found: FoundNotice): Promise<void> {
  if (found.element === handledNotice || hiddenHere) {
    return;
  }
  handledNotice = found.element;
  const { wording } = found.match;
  if (found.price !== null) {
    const actions: HTMLElement[] = [];
    if (found.placement === "elsewhere" || found.placement === "small-print") {
      const show = elementOf("button", "link", "Show the shop's notice");
      show.type = "button";
      show.addEventListener("click", () => showShopNotice(found.element));
      actions.push(show);
    }
    drawLine("notice", noticeLine(wording, found.placement), found.price, actions);
  } else {
    drawBanner(found);
  }
  const stored = await chrome.storage.local.get(SITES_KEY);
  await chrome.storage.local.set({
    [SITES_KEY]: sitesAfter(sitesFrom(stored[SITES_KEY]), {
      host: location.host,
      wording,
      placement: found.placement,
      at: Date.now(),
    }),
  });
}

/** Look for a notice under a root and handle it. */
function lookUnder(root: Element): void {
  const found = findNotice(root);
  if (found !== null) {
    handleNotice(found).catch((error: unknown) => {
      console.error("Your Price could not show the notice:", error);
    });
  }
}

/** Watch what the page adds, and look in it once the page is quiet. */
function watchAdditions(): void {
  const added = new Set<Element>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes" && record.target instanceof Element) {
        added.add(record.target);
      }
      for (const node of record.addedNodes) {
        const element = node instanceof Element ? node : node.parentElement;
        if (element !== null && !element.tagName.startsWith(OWN_TAG_PREFIX)) {
          added.add(element);
        }
      }
    }
    clearTimeout(timer);
    timer = setTimeout(() => {
      const roots = [...added].filter((element) => element.isConnected);
      added.clear();
      for (const root of roots) {
        if (!roots.some((other) => other !== root && other.contains(root))) {
          lookUnder(root);
        }
      }
    }, MUTATION_QUIET_MILLISECONDS);
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["title", "aria-label", "open", "hidden", "class", "style"],
  });
}

/** Ask the service worker for the signed-out copy of a product page. */
async function signedOutPage(address: string): Promise<SignedOutReply> {
  const request: SignedOutRequest = { type: "signed-out-page", address };
  try {
    return (await chrome.runtime.sendMessage(request)) as SignedOutReply;
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/** The price on a signed-out copy of this product page, or why there is none. */
async function signedOutCents(
  address: string,
  productId: string,
): Promise<{ cents: number } | { outcome: CheckOutcome }> {
  const reply = await signedOutPage(address);
  if (!reply.ok) {
    return { outcome: reply.reason === "unreadable" ? "unreadable" : "failed" };
  }
  const page = new DOMParser().parseFromString(reply.html, "text/html");
  const reading = readProductPage(page, address);
  if (reading === null || reading.productId !== productId || reading.priceCents === null) {
    return { outcome: "unreadable" };
  }
  return { cents: reading.priceCents };
}

/** Wait a while. */
function pause(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

/** How a comparison is told in the popup's "last check" line. */
function outcomeOf(comparison: Comparison): CheckOutcome {
  switch (comparison.kind) {
    case "same":
      return "same";
    case "close":
      return "close";
    case "different":
      return "different";
    default:
      return "unreadable";
  }
}

/** Check this product page's price signed out, and draw the line. */
async function checkSignedOut(): Promise<void> {
  const reading = readProductPage(document, location.href);
  if (reading === null) {
    return;
  }
  const anchor = priceAnchorOf(document, reading.shop);
  if (anchor === null || !isVisible(anchor)) {
    return;
  }
  const cacheKey = signedOutCacheKey(reading.shop, reading.productId);
  const cached = (await storedSession(cacheKey)) as
    | { at: number; yourCents: number | null; comparison: Comparison }
    | undefined;
  let comparison: Comparison;
  if (
    cached !== undefined &&
    Date.now() - cached.at < CHECK_KEPT_MILLISECONDS &&
    cached.yourCents === reading.priceCents
  ) {
    comparison = cached.comparison;
  } else {
    const first = await signedOutCents(reading.address, reading.productId);
    if ("outcome" in first) {
      await rememberCheck(reading.shop, first.outcome);
      return;
    }
    comparison = comparePrices(reading.priceCents, [first.cents]);
    if (comparison.kind === "confirm") {
      await pause(CONFIRM_DELAY_MILLISECONDS);
      const second = await signedOutCents(reading.address, reading.productId);
      comparison = comparePrices(reading.priceCents, [
        first.cents,
        "cents" in second ? second.cents : null,
      ]);
    }
    await chrome.storage.session
      .set({ [cacheKey]: { at: Date.now(), yourCents: reading.priceCents, comparison } })
      .catch(() => undefined);
    await rememberCheck(reading.shop, outcomeOf(comparison));
  }
  const view = checkLine(comparison);
  if (view === null || hiddenHere) {
    return;
  }
  const why = elementOf("a", "", "Why prices differ");
  why.href = WHY_ADDRESS;
  why.target = "_blank";
  why.rel = "noopener";
  drawLine("check", view, anchor, view.tone === "loud" ? [why] : []);
}

/** Keep how the last signed-out check went, for the popup. */
async function rememberCheck(shop: string, outcome: CheckOutcome): Promise<void> {
  await chrome.storage.session
    .set({ [LAST_CHECK_KEY]: { shop, outcome, at: Date.now() } })
    .catch(() => undefined);
}

/** Read the switches and do what they allow on this page. */
async function readThisPage(): Promise<void> {
  const stored = await chrome.storage.local.get([NOTICES_KEY, CHECK_KEY]);
  const hiddenHosts = await storedSession(HIDDEN_HOSTS_KEY);
  hiddenHere = Array.isArray(hiddenHosts) && hiddenHosts.includes(location.host);
  if (hiddenHere) {
    return;
  }
  if (noticesOnFrom(stored[NOTICES_KEY]) && !isPolicyPath(location.pathname)) {
    lookUnder(document.body);
    watchAdditions();
  }
  if (checkOnFrom(stored[CHECK_KEY])) {
    await checkSignedOut();
  }
}

/** Check the signed-out price again when a shop changes product without loading a page. */
function followAddressChanges(): void {
  let lastAddress = location.href;
  setInterval(() => {
    if (location.href === lastAddress) {
      return;
    }
    lastAddress = location.href;
    removeOwn("check");
    void chrome.storage.local.get(CHECK_KEY).then((stored) => {
      if (checkOnFrom(stored[CHECK_KEY]) && !hiddenHere) {
        setTimeout(() => {
          checkSignedOut().catch((error: unknown) => {
            console.error("Your Price could not check the signed-out price:", error);
          });
        }, SETTLE_MILLISECONDS);
      }
    });
  }, ADDRESS_CHECK_MILLISECONDS);
}

/** Read the page once it has settled, logging rather than breaking the page on failure. */
function readSoon(): void {
  setTimeout(() => {
    readThisPage().catch((error: unknown) => {
      console.error("Your Price could not read this page:", error);
    });
  }, SETTLE_MILLISECONDS);
}

if (document.body !== null) {
  if (document.readyState === "complete") {
    readSoon();
  } else {
    window.addEventListener("load", readSoon, { once: true });
  }
  followAddressChanges();
}
