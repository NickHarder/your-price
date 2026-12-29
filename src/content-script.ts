/**
 * The content script, in every page the manifest names and the frames in it, since shops put
 * checkouts and menus in frames. It does two things, each behind its own switch, and neither on a
 * site turned off:
 *
 * 1. It looks for a pricing notice ("This price was set by an algorithm using your personal
 *    data"), puts one line under the price it is about, or a banner when no price is near, and
 *    adds the site to the local list the popup shows. It watches what the page adds later, since
 *    checkout screens often draw the notice late.
 * 2. In the top frame of Amazon and Walmart product pages, when the signed-out check is on, it
 *    compares your price with the one a signed-out visitor sees (`signed-out-check.ts`) and says so
 *    under the price.
 *
 * It reads the page, adds its own lines in shadow roots, and sends nothing anywhere itself.
 */
import { isPolicyPath } from "./disclosure.ts";
import { hasRoom, isLeftOut, siteHostOf } from "./frames.ts";
import { bannerText, checkLine, noticeLine } from "./line-view.ts";
import type { FrameRequest, NoticeSeen, PageRequest, PageStatus, WhyRequest } from "./messages.ts";
import { buttonOf, drawBanner, drawLine, removeOwn } from "./own-lines.ts";
import {
  type FoundNotice,
  findNotice,
  isVisible,
  OWN_TAG_PREFIX,
  type ScanRoot,
  shadowRootsUnder,
} from "./page-scan.ts";
import { shopOfHost } from "./product-page.ts";
import {
  CHECK_KEY,
  checkOnFrom,
  NOTICES_KEY,
  noticesOnFrom,
  OFF_SITES_KEY,
  offSitesAfter,
  offSitesFrom,
} from "./settings.ts";
import { checkSignedOut } from "./signed-out-check.ts";

/** How long to wait after the page settles before reading it: prices are often drawn late. */
const SETTLE_MILLISECONDS = 600;

/** How long to wait after the page adds something before reading what it added. */
const MUTATION_QUIET_MILLISECONDS = 500;

/** The longest to wait on a page that never stops changing. */
const MUTATION_LONGEST_MILLISECONDS = 2000;

/** How often to look whether the address changed, on shops that change product without a load. */
const ADDRESS_CHECK_MILLISECONDS = 1000;

/** How many times to put a line back that the page took away, so the two never fight. */
const MOST_REDRAWS = 5;

/**
 * When to look again for components, after the first look: one that draws itself late changes
 * nothing in the page round it, so no change tells of it.
 */
const COMPONENT_LOOKS_MILLISECONDS = [2000, 6000] as const;

/** Whether this is the page itself, not a frame in it. */
const isTopFrame = window.top === window;

/** The site this page is part of. */
const siteHost = siteHostOf(location.host, [...location.ancestorOrigins]);

/** The outline put round the shop's own notice when "Show me" is pressed. */
const SHOWN_OUTLINE = "3px solid #a1122e";

/** How long that outline stays. */
const OUTLINE_MILLISECONDS = 6000;

/** The switches, as this page last read them. */
let switches = { notices: false, check: false, siteOff: false };

/** The notice on this page, what was drawn for it, and how often it was put back. */
let shown: { notice: FoundNotice; drawn: HTMLElement | null; redraws: number } | null = null;

/** Whether the banner was closed on this page: a page that draws its notice again won't reopen it. */
let bannerClosed = false;

/** Whether this page was added to the list of sites; a page counts once. */
let counted = false;

/** Tells what the page changed, in the document and in every shadow root found. */
let changeWatcher: MutationObserver | null = null;

/** The shadow roots watched already. */
const watchedShadows = new WeakSet<ShadowRoot>();

/** Tells when a notice that is out of sight comes into view. */
let sightWatcher: IntersectionObserver | null = null;

/** Log a failure rather than break the page. */
function logged(what: string): (error: unknown) => void {
  return (error) => console.error(`Your Price could not ${what}:`, error);
}

/** Scroll to the shop's own notice and outline it. */
function showShopNotice(notice: Element): void {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  notice.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
  if (notice instanceof HTMLElement) {
    const { outline, outlineOffset } = notice.style;
    if (outline !== SHOWN_OUTLINE) {
      notice.style.outline = SHOWN_OUTLINE;
      notice.style.outlineOffset = "3px";
      setTimeout(() => {
        notice.style.outline = outline;
        notice.style.outlineOffset = outlineOffset;
      }, OUTLINE_MILLISECONDS);
    }
  }
}

/** Take away what is drawn for the notice. */
function clearNotice(): void {
  removeOwn("notice");
  removeOwn("banner");
  sightWatcher?.disconnect();
  shown = null;
}

/** Turn this site off or on. In a private window it lasts as long as the page, and isn't kept. */
async function turnSite(isOff: boolean): Promise<void> {
  if (chrome.extension.inIncognitoContext) {
    applySwitches({ ...switches, siteOff: isOff });
    return;
  }
  const stored = await chrome.storage.local.get(OFF_SITES_KEY);
  await chrome.storage.local.set({
    [OFF_SITES_KEY]: offSitesAfter(offSitesFrom(stored[OFF_SITES_KEY]), siteHost, isOff),
  });
  await readSwitches();
}

/** "Turn off here", with an undo left in the line's place. */
function turnOffButton(price: Element): HTMLButtonElement {
  return buttonOf("link", "Turn off here", () => {
    turnSite(true)
      .then(() => {
        const undo = buttonOf("link", "Undo", () => {
          turnSite(false).catch(logged("turn this site on"));
        });
        const view = { tone: "quiet", headline: "Off on this site.", detail: null } as const;
        drawLine("off", view, price, [undo]);
        undo.focus();
      })
      .catch(logged("turn this site off"));
  });
}

/** Draw the line or banner for a notice, or nothing while it is out of sight with no price near. */
function drawNotice(found: FoundNotice): HTMLElement | null {
  const showIt = (): void => showShopNotice(found.element);
  if (found.price === null) {
    return found.placement === "hidden" || bannerClosed
      ? null
      : drawBanner(bannerText(found.match.wording), found.element, showIt, () => {
          bannerClosed = true;
        });
  }
  const canShow = found.placement === "elsewhere" || found.placement === "small-print";
  return drawLine("notice", noticeLine(found.match.wording, found.placement), found.price, [
    ...(canShow ? [buttonOf("link", "Show the shop’s notice", showIt)] : []),
    turnOffButton(found.price),
  ]);
}

/** Ask the service worker to add the site to the list the popup shows, once a page. */
function countSite(found: FoundNotice): void {
  if (counted) {
    return;
  }
  counted = true;
  const seen: NoticeSeen = {
    type: "notice-seen",
    wording: found.match.wording,
    placement: found.placement,
    siteHost,
  };
  chrome.runtime.sendMessage(seen).catch(logged("add this site to the list"));
}

/** Show a notice the page holds. */
function showNotice(found: FoundNotice, redraws = 0): void {
  clearNotice();
  const drawn = drawNotice(found);
  shown = { notice: found, drawn, redraws };
  if (drawn !== null) {
    countSite(found);
    return;
  }
  // A page can carry a notice it hasn't given: say nothing until it is on screen.
  sightWatcher = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting) && isVisible(found.element)) {
      lookUnder([found.element]);
    }
  });
  sightWatcher.observe(found.element);
}

/** What to tell the watcher to watch for. */
const WATCHED_CHANGES: MutationObserverInit = {
  childList: true,
  subtree: true,
  characterData: true,
  attributes: true,
  attributeFilter: ["title", "aria-label", "data-tooltip", "data-tip"],
};

/** The shadow roots under some roots that weren't known, watched from now on. */
function newShadowsUnder(roots: readonly Element[]): ShadowRoot[] {
  const found = roots
    .flatMap((root) => shadowRootsUnder(root))
    .filter((shadow) => !watchedShadows.has(shadow));
  for (const shadow of found) {
    watchedShadows.add(shadow);
    changeWatcher?.observe(shadow, WATCHED_CHANGES);
  }
  return found;
}

/** Whether a notice is wanted on this page. */
function wantsNotices(): boolean {
  return switches.notices && !switches.siteOff;
}

/** Look for a notice under some elements and in the components there. */
function lookUnder(elements: readonly Element[]): void {
  if (wantsNotices()) {
    lookIn([...elements, ...newShadowsUnder(elements)]);
  }
}

/** Look for a notice in some roots, and show the first one that tells more than what is shown. */
function lookIn(roots: readonly ScanRoot[]): void {
  if (!wantsNotices() || isPolicyPath(location.pathname)) {
    return;
  }
  // A line stays while its notice does; only a banner or a hidden notice can be bettered.
  if (shown?.notice.price != null && shown.notice.placement !== "hidden") {
    return;
  }
  for (const root of roots) {
    const found = findNotice(root);
    if (found === null) {
      continue;
    }
    const tellsMore =
      shown === null ||
      (shown.drawn === null && found.placement !== "hidden") ||
      (shown.notice.price === null && found.price !== null);
    if (tellsMore) {
      showNotice(found);
      return;
    }
  }
}

/** Keep the line true to the page: gone with its notice, back when only the line was taken. */
function keepShown(): void {
  if (shown === null) {
    return;
  }
  const { notice, drawn, redraws } = shown;
  if (!notice.element.isConnected) {
    clearNotice();
    return;
  }
  const priceGone = notice.price !== null && !notice.price.isConnected;
  const lineGone = notice.price !== null && drawn?.isConnected === false;
  if ((priceGone || lineGone) && redraws < MOST_REDRAWS) {
    const again = findNotice(notice.element);
    if (again === null) {
      clearNotice();
    } else {
      showNotice(again, redraws + 1);
    }
  }
}

/** Watch what the page adds, and look in it once the page is quiet, or has been busy a while. */
function watchPage(): void {
  const changed = new Set<Element>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waitingSince = 0;
  const readChanges = (): void => {
    timer = undefined;
    const roots = [...changed].filter((element) => element.isConnected);
    const insideAnother = (element: Element): boolean => {
      for (let node = element.parentElement; node !== null; node = node.parentElement) {
        if (changed.has(node)) {
          return true;
        }
      }
      return false;
    };
    const outermost = roots.filter((root) => !insideAnother(root));
    changed.clear();
    keepShown();
    lookUnder(outermost);
  };
  changeWatcher = new MutationObserver((records) => {
    if (!wantsNotices()) {
      return;
    }
    const sizeBefore = changed.size;
    let removed = false;
    for (const record of records) {
      if (record.type !== "childList") {
        // New words in a text node, or a tooltip's.
        const target =
          record.target instanceof Element ? record.target : record.target.parentElement;
        if (target !== null) {
          changed.add(target);
        }
        continue;
      }
      removed ||= record.removedNodes.length > 0;
      for (const node of record.addedNodes) {
        const element = node instanceof Element ? node : node.parentElement;
        if (element !== null && !element.tagName.startsWith(OWN_TAG_PREFIX)) {
          changed.add(element);
        }
      }
    }
    if (changed.size === sizeBefore && !(removed && shown !== null)) {
      return;
    }
    const now = Date.now();
    if (timer === undefined) {
      waitingSince = now;
    } else {
      clearTimeout(timer);
    }
    const longestLeft = MUTATION_LONGEST_MILLISECONDS - (now - waitingSince);
    timer = setTimeout(
      readChanges,
      Math.max(0, Math.min(MUTATION_QUIET_MILLISECONDS, longestLeft)),
    );
  });
  // The whole document, since some shops swap the body itself when they change page.
  changeWatcher.observe(document.documentElement, WATCHED_CHANGES);
}

/** Compare this page's price with the signed-out one, once the page is in front, and say so. */
async function checkThisPage(): Promise<void> {
  if (
    !isTopFrame ||
    !switches.check ||
    switches.siteOff ||
    shopOfHost(location.hostname) === null
  ) {
    return;
  }
  if (document.hidden) {
    document.addEventListener("visibilitychange", startCheck, { once: true });
    return;
  }
  const result = await checkSignedOut();
  const view = result === null ? null : checkLine(result.comparison);
  if (result === null || view === null || !switches.check || switches.siteOff) {
    return;
  }
  const why = buttonOf("link", "Why prices differ", () => {
    void chrome.runtime.sendMessage({ type: "open-why" } satisfies WhyRequest);
  });
  drawLine("check", view, result.price, [
    ...(view.tone === "loud" ? [why] : []),
    turnOffButton(result.price),
  ]);
}

/** Start the signed-out check, logging a failure. */
function startCheck(): void {
  checkThisPage().catch(logged("check the signed-out price"));
}

/** Check again when a shop changes product without loading a page. */
function followAddressChanges(): void {
  let lastAddress = location.href;
  setInterval(() => {
    if (location.href !== lastAddress) {
      lastAddress = location.href;
      removeOwn("check");
      setTimeout(startCheck, SETTLE_MILLISECONDS);
    }
  }, ADDRESS_CHECK_MILLISECONDS);
}

/** Take up new switches: draw what is now on, take away what is now off. */
function applySwitches(next: typeof switches): void {
  const before = switches;
  switches = next;
  const noticesOn = next.notices && !next.siteOff;
  const checkOn = next.check && !next.siteOff;
  if (!next.siteOff) {
    removeOwn("off");
  }
  if (!noticesOn) {
    clearNotice();
  } else if (!before.notices || before.siteOff) {
    newShadowsUnder([document.body]); // Watched from now on.
    lookIn([document.body, ...shadowRootsUnder(document.body)]);
  }
  if (!checkOn) {
    removeOwn("check");
  } else if (!before.check || before.siteOff) {
    startCheck();
  }
}

/** Read the switches from storage and take them up. */
async function readSwitches(): Promise<void> {
  const stored = await chrome.storage.local.get([NOTICES_KEY, CHECK_KEY, OFF_SITES_KEY]);
  applySwitches({
    notices: noticesOnFrom(stored[NOTICES_KEY]),
    check: checkOnFrom(stored[CHECK_KEY]),
    siteOff: offSitesFrom(stored[OFF_SITES_KEY]).includes(siteHost),
  });
}

/** Answer the popup: what this page holds, after turning the site off or on if it asks. */
function answerPopup(): void {
  chrome.runtime.onMessage.addListener((message: unknown, sender, reply) => {
    if (sender.id !== chrome.runtime.id) {
      return false;
    }
    const request = message as Partial<PageRequest> | FrameRequest | null;
    if (request?.type === "frame-notice") {
      if (!isTopFrame && shown?.drawn != null) {
        reply(shown.notice.placement);
      }
      return false;
    }
    if (request?.type !== "page-status") {
      return false;
    }
    if (!isTopFrame) {
      // The page answers. In a private window nothing is stored to tell a frame, so it is told here.
      if (request.turnSite !== undefined && chrome.extension.inIncognitoContext) {
        applySwitches({ ...switches, siteOff: request.turnSite === "off" });
      }
      return false;
    }
    const answer = (): void => {
      reply({
        host: siteHost,
        siteOff: switches.siteOff,
        notice: shown?.notice.placement ?? null,
      } satisfies PageStatus);
    };
    if (request.turnSite === undefined) {
      answer();
      return false;
    }
    turnSite(request.turnSite === "off")
      .catch(logged("change this site's switch"))
      .finally(answer);
    return true;
  });
}

/** Start on this page. */
function start(): void {
  const takeUp = (): void => {
    readSwitches().catch(logged("read its settings"));
  };
  watchPage();
  takeUp();
  for (const wait of COMPONENT_LOOKS_MILLISECONDS) {
    setTimeout(() => {
      if (wantsNotices()) {
        lookIn(newShadowsUnder([document.body]));
      }
    }, wait);
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (
      area === "local" &&
      [NOTICES_KEY, CHECK_KEY, OFF_SITES_KEY].some((key) => changes[key] !== undefined) &&
      !chrome.extension.inIncognitoContext
    ) {
      takeUp();
    }
  });
  if (isTopFrame && shopOfHost(location.hostname) !== null) {
    followAddressChanges();
  }
}

/** Whether Your Price stays out of this frame: the manifest leaves out the site it is in. */
function isFrameLeftOut(): boolean {
  const excluded = chrome.runtime.getManifest().content_scripts?.[0]?.exclude_matches ?? [];
  return !isTopFrame && isLeftOut(siteHost, excluded);
}

/** Start now, or for a frame too small to show a person anything, once it has grown. */
function startWithRoom(): void {
  if (isTopFrame || hasRoom(window.innerWidth, window.innerHeight)) {
    start();
  } else {
    window.addEventListener("resize", startWithRoom, { once: true });
  }
}

if (document.body !== null && !isFrameLeftOut()) {
  answerPopup();
  const startSoon = (): void => {
    setTimeout(startWithRoom, SETTLE_MILLISECONDS);
  };
  if (document.readyState === "complete") {
    startSoon();
  } else {
    window.addEventListener("load", startSoon, { once: true });
  }
}
