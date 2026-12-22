/**
 * What Your Price draws on a page: the line under a price, the banner for a notice with no price
 * near it, and the short "off" line with its undo. Each is built with `createElement` and
 * `textContent` in its own shadow root.
 */
import type { LineView } from "./line-view.ts";
import { type LineSpot, lineSpotOf, OWN_TAG_PREFIX } from "./page-scan.ts";

/** The line's own element name, so the page's styles never reach inside it. */
const LINE_TAG = `${OWN_TAG_PREFIX.toLowerCase()}line`;

/** The banner's own element name. */
const BANNER_TAG = `${OWN_TAG_PREFIX.toLowerCase()}banner`;

/** What a line is about: there is at most one of each on a page. */
export type LineKind = "notice" | "check" | "off";

/**
 * The look of the line and the banner, in the family's tokens, Your Price's crimson its accent.
 * Light only: they sit on the shop's own page, which stays white when the computer is in dark mode,
 * and each has its own ground, so a dark page can't make it unreadable.
 */
const OWN_STYLE = `
:host { all: initial; }
:host(${LINE_TAG}) { display: block; margin: 6px 0 10px; flex: 1 0 100%; grid-column: 1 / -1; }
.line, .banner {
  --ink: #1f2430; --muted: #5b5f6b; --accent: #a1122e; --wash: #fcedef;
  font: 13px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; color: var(--muted);
}
.line {
  display: flex; gap: 4px 8px; align-items: baseline; flex-wrap: wrap; text-align: start;
  background: #ffffff; padding: 2px 10px; border-radius: 4px; max-width: 34rem;
}
.line.loud {
  color: var(--ink); background: var(--wash); border-left: 3px solid var(--accent);
  padding: 8px 10px;
}
.mark { font-weight: 700; color: var(--accent); letter-spacing: 0.02em; white-space: nowrap; }
.loud .headline { font-weight: 700; color: var(--ink); }
.actions { display: flex; flex-wrap: wrap; gap: 0 14px; flex-basis: 100%; }
.quiet .actions { flex-basis: auto; }
button.link {
  font: inherit; color: var(--accent); background: none; border: 0; padding: 0; cursor: pointer;
  min-height: 24px; text-decoration: underline; text-underline-offset: 2px;
}
button:focus-visible { outline: 3px solid var(--ink); outline-offset: 2px; border-radius: 2px; }
.banner {
  position: fixed; inset: 12px 12px auto auto; z-index: 2147483647; max-width: min(26rem, calc(100vw - 24px));
  box-sizing: border-box; display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: center;
  color: var(--ink); background: #ffffff; border: 1px solid #e4ded1; border-left: 4px solid var(--accent);
  border-radius: 8px; padding: 10px 40px 10px 12px; box-shadow: 0 6px 24px rgb(31 36 48 / 0.18);
}
.banner p { margin: 0; flex: 1 1 12rem; min-width: 0; }
button.solid {
  font: inherit; font-weight: 600; color: #ffffff; background: var(--accent); border: 0;
  border-radius: 1rem; padding: 4px 12px; cursor: pointer; white-space: nowrap;
}
button.close {
  font: 18px/1 system-ui, sans-serif; color: var(--muted); background: none; border: 0;
  position: absolute; top: 6px; right: 6px; width: 28px; height: 28px; cursor: pointer;
}
@media (prefers-reduced-motion: no-preference) {
  .banner { animation: drop-in 180ms ease-out; }
  @keyframes drop-in { from { transform: translateY(-8px); opacity: 0; } }
}
`;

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

/**
 * Make a button for a line or banner. Only a person's own press counts, since a page can reach the
 * button and press it from a script.
 *
 * @param className - "link", "solid" or "close".
 * @param text - Its words.
 * @param onPress - What it does.
 * @returns The button.
 */
export function buttonOf(className: string, text: string, onPress: () => void): HTMLButtonElement {
  const button = elementOf("button", className, text);
  button.type = "button";
  button.addEventListener("click", (event) => {
    if (event.isTrusted) {
      onPress();
    }
  });
  return button;
}

/** What is drawn now, by kind: a selector on the page wouldn't reach a line in a shop's component. */
const drawnHosts = new Map<string, HTMLElement>();

/** A shadow host with the family's style in it, closed, so a page's script can't change its words. */
function shadowHostOf(tagName: string, kind: string): { host: HTMLElement; shadow: ShadowRoot } {
  const host = document.createElement(tagName);
  host.dataset.yourPrice = kind;
  // Shops hide elements the browser doesn't know (`:not(:defined)`) until their script runs, which
  // for this one is never.
  for (const [property, value] of [
    ["display", "block"],
    ["visibility", "visible"],
    ["opacity", "1"],
  ] as const) {
    host.style.setProperty(property, value, "important");
  }
  const shadow = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = OWN_STYLE;
  shadow.append(style);
  drawnHosts.set(kind, host);
  return { host, shadow };
}

/**
 * Remove Your Price's lines or banner from the page.
 *
 * @param kind - Which: a line's kind, or "banner".
 */
export function removeOwn(kind: LineKind | "banner"): void {
  drawnHosts.get(kind)?.remove();
  drawnHosts.delete(kind);
}

/** Put a line in its spot, after any other line of ours already there. */
function placeLine(host: HTMLElement, spot: LineSpot): void {
  if (spot.place === "inside") {
    spot.element.append(host);
    return;
  }
  let after = spot.element;
  while (after.nextElementSibling?.tagName === LINE_TAG.toUpperCase()) {
    after = after.nextElementSibling;
  }
  after.after(host);
}

/**
 * Draw a line under a price.
 *
 * @param kind - What it is about; a line of the same kind goes first.
 * @param view - The line's words.
 * @param price - The price it is about.
 * @param actions - Buttons after the words.
 * @returns The line's element.
 */
export function drawLine(
  kind: LineKind,
  view: LineView,
  price: Element,
  actions: readonly HTMLElement[],
): HTMLElement {
  removeOwn(kind);
  const { host, shadow } = shadowHostOf(LINE_TAG, kind);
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
  const actionRow = elementOf("span", "actions", "");
  for (const action of actions) {
    actionRow.append(action, " ");
  }
  line.append(" ", actionRow);
  shadow.append(line);
  placeLine(host, lineSpotOf(price));
  return host;
}

/**
 * Draw the banner, for a notice with no price near it. Escape or × closes it.
 *
 * @param text - Its sentence.
 * @param notice - The shop's notice. In a modal dialog the banner goes in the dialog too, since
 *   nothing outside one can be pressed.
 * @param showNotice - Takes the person to the shop's notice.
 * @param onClose - Told when the person closes it.
 * @returns The banner's element.
 */
export function drawBanner(
  text: string,
  notice: Element,
  showNotice: () => void,
  onClose: () => void,
): HTMLElement {
  removeOwn("banner");
  const { host, shadow } = shadowHostOf(BANNER_TAG, "banner");
  const banner = elementOf("div", "banner", "");
  banner.setAttribute("role", "region");
  banner.setAttribute("aria-label", "Your Price");
  const sentence = elementOf("p", "", "");
  sentence.setAttribute("role", "status");
  const closeBanner = (): void => {
    if (host.isConnected) {
      onClose();
    }
    host.remove();
    document.removeEventListener("keydown", closeOnEscape, true);
  };
  const closeOnEscape = (event: KeyboardEvent): void => {
    if (event.key === "Escape" && event.isTrusted) {
      closeBanner();
    }
  };
  const close = buttonOf("close", "×", closeBanner);
  close.setAttribute("aria-label", "Close Your Price’s banner");
  banner.append(
    elementOf("span", "mark", "Your Price"),
    sentence,
    buttonOf("solid", "Show me", showNotice),
    close,
  );
  shadow.append(banner);
  document.addEventListener("keydown", closeOnEscape, true);
  (notice.closest("dialog:modal") ?? document.documentElement).append(host);
  // Written once the banner is on the page, so a screen reader hears it.
  sentence.textContent = text;
  return host;
}
