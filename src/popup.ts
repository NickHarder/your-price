/**
 * The toolbar popup: the notice switch, what this page holds and this site's own switch, the
 * signed-out check and how the last one went, the sites that showed a pricing notice, and a way to
 * forget that list. Its words come from `line-view.ts`.
 *
 * Turning the signed-out check on asks Chrome for access to the shops it loads; turning it off
 * gives that access back.
 */
import { type CheckOutcome, lastCheckText, pageView, siteLine, sitesSummary } from "./line-view.ts";
import type { FrameRequest, PageRequest, PageStatus } from "./messages.ts";
import type { Shop } from "./product-page.ts";
import { LAST_CHECK_KEY } from "./session-keys.ts";
import { CHECK_KEY, CHECK_ORIGINS, checkOnFrom, NOTICES_KEY, noticesOnFrom } from "./settings.ts";
import { SITES_KEY, sitesFrom } from "./sites.ts";

/** Thrown when the popup's page lacks an element its script draws into. */
class PopupElementMissingError extends Error {
  override readonly name = "PopupElementMissingError";
}

/** Return the popup's element with this id, of the expected kind. */
function popupElement<ElementKind extends HTMLElement>(
  elementId: string,
  elementKind: new () => ElementKind,
): ElementKind {
  const element = document.getElementById(elementId);
  if (!(element instanceof elementKind)) {
    throw new PopupElementMissingError(`popup.html has no #${elementId}: rebuild the extension.`);
  }
  return element;
}

const noticesSwitch = popupElement("notices-switch", HTMLButtonElement);
const pageText = popupElement("page-text", HTMLParagraphElement);
const siteRow = popupElement("site-row", HTMLDivElement);
const siteLabel = popupElement("site-label", HTMLSpanElement);
const siteSwitch = popupElement("site-switch", HTMLButtonElement);
const checkSwitch = popupElement("check-switch", HTMLButtonElement);
const lastCheckLine = popupElement("last-check", HTMLParagraphElement);
const sitesSummaryLine = popupElement("sites-summary", HTMLParagraphElement);
const sitesList = popupElement("sites-list", HTMLUListElement);
const showAllButton = popupElement("show-all", HTMLButtonElement);
const forgetRow = popupElement("forget-row", HTMLDivElement);
const forgetButton = popupElement("forget", HTMLButtonElement);
const forgetConfirmButton = popupElement("forget-confirm", HTMLButtonElement);
const saidLine = popupElement("said", HTMLParagraphElement);

/** How many sites the list shows before "Show all". */
const SITES_SHOWN_FIRST = 5;

/** Whether "Show all" was pressed. */
let showAllSites = false;

/** Show a switch's state. */
function setSwitch(control: HTMLButtonElement, isOn: boolean): void {
  control.textContent = isOn ? "On" : "Off";
  control.setAttribute("aria-checked", isOn ? "true" : "false");
}

/** Whether Chrome has given access to every shop the check loads. */
function hasShopAccess(): Promise<boolean> {
  return chrome.permissions.contains({ origins: [...CHECK_ORIGINS] });
}

/** Ask the page in front, then its frames, what it holds; null when Your Price doesn't run there. */
async function askPage(turnSite?: "off" | "on"): Promise<PageStatus | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) {
    return null;
  }
  const request: PageRequest = {
    type: "page-status",
    ...(turnSite === undefined ? {} : { turnSite }),
  };
  try {
    const status = (await chrome.tabs.sendMessage(tab.id, request, { frameId: 0 })) as
      | PageStatus
      | undefined;
    if (status === undefined || status.siteOff || status.notice !== null) {
      return status ?? null;
    }
    const framed = (await chrome.tabs.sendMessage(tab.id, {
      type: "frame-notice",
    } satisfies FrameRequest)) as PageStatus["notice"] | undefined;
    return { ...status, notice: framed ?? null };
  } catch {
    return null;
  }
}

/** Draw what the page in front holds, and its site's switch. */
function drawPage(status: PageStatus | null): void {
  const view = pageView(status);
  pageText.textContent = view.text;
  siteRow.hidden = view.site === null;
  if (view.site !== null) {
    siteLabel.textContent = view.site.label;
    setSwitch(siteSwitch, view.site.isOn);
  }
}

/** Read the last check from the session's memory, or null. */
async function lastCheck(): Promise<{ shop: Shop; outcome: CheckOutcome } | null> {
  const stored = (await chrome.storage.session.get(LAST_CHECK_KEY))[LAST_CHECK_KEY] as
    | { shop: Shop; outcome: CheckOutcome }
    | undefined;
  return stored ?? null;
}

/** Read storage and draw the popup. */
async function draw(): Promise<void> {
  const stored = await chrome.storage.local.get([NOTICES_KEY, CHECK_KEY, SITES_KEY]);
  setSwitch(noticesSwitch, noticesOnFrom(stored[NOTICES_KEY]));
  const checkOn = checkOnFrom(stored[CHECK_KEY]) && (await hasShopAccess());
  setSwitch(checkSwitch, checkOn);
  const last = checkOn ? await lastCheck() : null;
  if (last !== null) {
    lastCheckLine.textContent = lastCheckText(last.shop, last.outcome);
  }
  const sites = sitesFrom(stored[SITES_KEY]);
  sitesSummaryLine.textContent = sitesSummary(sites.length);
  sitesList.replaceChildren(
    ...sites.slice(0, showAllSites ? sites.length : SITES_SHOWN_FIRST).map((site) => {
      const line = siteLine(site);
      const item = document.createElement("li");
      const name = document.createElement("span");
      name.className = "site-name";
      name.textContent = line.name;
      const detail = document.createElement("span");
      detail.className = "site-detail";
      detail.textContent = line.detail;
      item.append(name, detail);
      return item;
    }),
  );
  showAllButton.hidden = showAllSites || sites.length <= SITES_SHOWN_FIRST;
  showAllButton.textContent = `Show all ${sites.length}`;
  forgetRow.hidden = sites.length === 0;
}

noticesSwitch.addEventListener("click", () => {
  const turnOn = noticesSwitch.getAttribute("aria-checked") !== "true";
  void chrome.storage.local.set({ [NOTICES_KEY]: turnOn }).then(draw);
});

siteSwitch.addEventListener("click", () => {
  const isOn = siteSwitch.getAttribute("aria-checked") === "true";
  void askPage(isOn ? "off" : "on").then(drawPage);
});

checkSwitch.addEventListener("click", () => {
  const turnOn = checkSwitch.getAttribute("aria-checked") !== "true";
  if (turnOn) {
    // Chrome's prompt can close the popup before the answer comes, so the choice is kept first; it
    // takes effect only with the access. Asked straight away, inside the click, as Chrome requires.
    void chrome.storage.local.set({ [CHECK_KEY]: true });
    void chrome.permissions.request({ origins: [...CHECK_ORIGINS] }).then(async (granted) => {
      await chrome.storage.local.set({ [CHECK_KEY]: granted });
      lastCheckLine.textContent = granted
        ? "On. Open a product on Amazon or Walmart."
        : "Chrome didn’t give access to the shops, so the check stays off.";
      await draw();
    });
    return;
  }
  void (async () => {
    await chrome.storage.local.set({ [CHECK_KEY]: false });
    await chrome.permissions.remove({ origins: [...CHECK_ORIGINS] });
    lastCheckLine.textContent = "Off. Your Price no longer loads any shop’s pages.";
    await draw();
  })();
});

showAllButton.addEventListener("click", () => {
  showAllSites = true;
  void draw().then(() => forgetButton.focus());
});

forgetButton.addEventListener("click", () => {
  forgetConfirmButton.hidden = false;
  forgetConfirmButton.focus();
});

forgetConfirmButton.addEventListener("click", () => {
  void (async () => {
    await chrome.storage.local.remove(SITES_KEY);
    forgetConfirmButton.hidden = true;
    saidLine.textContent = "The list is forgotten.";
    await draw();
    saidLine.focus();
  })();
});

askPage().then(drawPage, () => drawPage(null));

draw().catch((error: unknown) => {
  console.error("Your Price could not read its settings:", error);
  sitesSummaryLine.textContent = "Couldn’t read Your Price’s settings. Try reopening.";
});
