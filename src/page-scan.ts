/**
 * Finding a pricing notice on a page, where the shop put it, and the price it is about. Reads the
 * DOM and changes nothing.
 *
 * A notice can be plain text, small print, text the page hides until a click (a collapsed section,
 * a closed dialog), or a tooltip in an element's `title` or `aria-label`. Each is read by its
 * block, the nearest element that isn't inline formatting, so a short notice is told apart from a
 * paragraph that quotes the law.
 *
 * Shops built from web components keep parts of a page in shadow roots, which a walk of the page
 * passes by. `shadowRootsUnder` lists them so each is read as a page of its own, and the way up from
 * a notice to its price goes through them.
 */
import {
  BLOCK_MARK,
  type DisclosureMatch,
  findDisclosure,
  LONGEST_BLOCK_READ_CHARACTERS,
  mightHoldDisclosure,
  NOTICE_WORD,
} from "./disclosure.ts";
import { holdsPrice, namesCurrency } from "./money.ts";
import type { Placement } from "./sites.ts";

/** A notice found on the page. */
export interface FoundNotice {
  readonly match: DisclosureMatch;
  /** The block that holds the notice, or the element whose tooltip holds it. */
  readonly element: Element;
  readonly placement: Placement;
  /** The price it is about, or null when no price is near it. */
  readonly price: Element | null;
}

/** Tags that format words inside a block; a notice's block is the nearest ancestor not one of them. */
const INLINE_TAGS = new Set([
  "A",
  "ABBR",
  "B",
  "BDI",
  "CITE",
  "EM",
  "FONT",
  "I",
  "LABEL",
  "MARK",
  "S",
  "SMALL",
  "SPAN",
  "STRONG",
  "SUB",
  "SUP",
  "TIME",
  "U",
]);

/** Elements whose text is never a notice a shopper reads. */
const SKIPPED_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "TEXTAREA", "INPUT"]);

/** Elements that quote someone else's words, or hold the reader's own. */
const QUOTING_ELEMENTS =
  "blockquote, q, cite, code, pre, [contenteditable=''], [contenteditable='true']";

/** Structured data that says a page is an article or a discussion, which can only quote a notice. */
const ARTICLE_DATA = /"@type"\s*:\s*\[?\s*"(?:\w*Article|BlogPosting|DiscussionForumPosting)"/;

/** Attributes that hold a tooltip's words. */
const TOOLTIP_ATTRIBUTES = ["title", "aria-label", "data-tooltip", "data-tip"] as const;

/** Text smaller than this, in pixels, is small print. */
const SMALL_PRINT_PIXELS = 12;

/** How many ancestors up from the notice to look for its price. */
const PRICE_SEARCH_LEVELS = 6;

/** A price this far from the notice, in pixels, is near it; further is "elsewhere". */
const NEAR_PRICE_PIXELS = 200;

/** More prices than this together are a list of things, and a notice there is about no single one. */
const MOST_PRICES_IN_ONE_ORDER = 12;

/** Enough prices to know a list from an order, so a page of thousands isn't read whole. */
const MOST_PRICES_READ = 60;

/** How far up from a currency to look for the element that holds the whole price. */
const PRICE_PART_LEVELS = 3;

/** An element's own words, at most this long, can be a price; longer is a sentence. */
const LONGEST_PRICE_TEXT = 24;

/**
 * The tag name Your Price's own elements start with, so it never reads its own lines.
 */
export const OWN_TAG_PREFIX = "YOUR-PRICE-";

/** The most shadow roots read on a page, so one of endless components isn't read whole. */
const MOST_SHADOW_ROOTS = 1000;

/** What a page can be read under: an element, or a component's shadow root. */
export type ScanRoot = Element | ShadowRoot;

/**
 * An element's shadow root, or null. Chrome shows an extension the closed ones of custom elements
 * too, which a page keeps from its own scripts and not from the person looking at it.
 */
function shadowRootOf(element: Element): ShadowRoot | null {
  if (element.shadowRoot !== null) {
    return element.shadowRoot;
  }
  return element.localName.includes("-") && typeof chrome !== "undefined"
    ? (chrome.dom?.openOrClosedShadowRoot(element as HTMLElement) ?? null)
    : null;
}

/**
 * List the shadow roots under a root, and those inside them, leaving out Your Price's own.
 *
 * @param root - Where to look; an element's own shadow root counts.
 * @returns The shadow roots, outermost first, at most `MOST_SHADOW_ROOTS`.
 */
export function shadowRootsUnder(root: ScanRoot): ShadowRoot[] {
  const found: ShadowRoot[] = [];
  const waiting: ScanRoot[] = [root];
  for (let next = waiting.shift(); next !== undefined; next = waiting.shift()) {
    const elements =
      next instanceof Element ? [next, ...next.querySelectorAll("*")] : next.querySelectorAll("*");
    for (const element of elements) {
      const shadow = element.tagName.startsWith(OWN_TAG_PREFIX) ? null : shadowRootOf(element);
      if (shadow !== null) {
        found.push(shadow);
        waiting.push(shadow);
        if (found.length >= MOST_SHADOW_ROOTS) {
          return found;
        }
      }
    }
  }
  return found;
}

/** The element a node is in: its parent, or the component whose shadow root it is at the top of. */
function parentAcross(node: Node): Element | null {
  if (node.parentElement !== null) {
    return node.parentElement;
  }
  const root = node.parentNode;
  return root instanceof ShadowRoot ? root.host : null;
}

/** Whether an element, or anything it is in, matches a selector; through shadow roots too. */
function isWithin(element: Element, selector: string): boolean {
  for (let node: Element | null = element; node !== null; node = parentAcross(node)) {
    if (node.matches(selector)) {
      return true;
    }
  }
  return false;
}

/** The text nodes under an element, those in its components' shadow roots included. */
function* textNodesUnder(root: ScanRoot): Generator<Text> {
  const walker = (root.ownerDocument ?? document).createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
  );
  for (let node: Node | null = root; node !== null; node = walker.nextNode()) {
    if (node instanceof Element) {
      const shadow = shadowRootOf(node);
      if (shadow !== null) {
        yield* textNodesUnder(shadow);
      }
    } else if (node instanceof Text) {
      yield node;
    }
  }
}

/**
 * The block of an element: itself, or its nearest ancestor that isn't inline formatting. A line
 * goes after a price's block, so it never splits the price from the words beside it.
 *
 * @param element - Any element.
 * @returns Its block.
 */
export function blockOf(element: Element): Element {
  let block: Element = element;
  while (INLINE_TAGS.has(block.tagName) && block.parentElement !== null) {
    block = block.parentElement;
  }
  return block;
}

/** Whether an element is inside Your Price's own lines or a skipped element. */
function isSkipped(element: Element): boolean {
  for (let node: Element | null = element; node !== null; node = parentAcross(node)) {
    if (SKIPPED_TAGS.has(node.tagName) || node.tagName.startsWith(OWN_TAG_PREFIX)) {
      return true;
    }
  }
  return false;
}

/**
 * A block's words as a person reads them: a space where a line breaks, `BLOCK_MARK` between a
 * block's words and the next's, and nothing from scripts or styles. `textContent` alone runs
 * "ALGORITHM<br>USING" together, and a notice into the button after it.
 */
function wordsOfBlock(block: Element): string {
  let words = "";
  let lastBlock: Element | null = null;
  const walker = block.ownerDocument.createTreeWalker(
    block,
    NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
  );
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (node instanceof Element) {
      words += node.tagName === "BR" ? " " : "";
    } else if (parent !== null && !SKIPPED_TAGS.has(parent.tagName) && node.nodeValue?.trim()) {
      const ownBlock = blockOf(parent);
      words += lastBlock === null || lastBlock === ownBlock ? "" : ` ${BLOCK_MARK} `;
      words += node.nodeValue;
      lastBlock = ownBlock;
    } else {
      words += " ";
    }
    if (words.length > LONGEST_BLOCK_READ_CHARACTERS * 4) {
      return "";
    }
  }
  return words;
}

/** Whether a page is an article or a discussion, by what it tells search engines. */
function isArticle(page: Document): boolean {
  const kind = page.querySelector("meta[property='og:type']")?.getAttribute("content") ?? "";
  return (
    kind.toLowerCase() === "article" ||
    [...page.querySelectorAll("script[type='application/ld+json']")].some((data) =>
      ARTICLE_DATA.test(data.textContent ?? ""),
    )
  );
}

/** Whether an element is drawn where a shopper can see it. */
export function isVisible(element: Element): boolean {
  if (typeof element.checkVisibility === "function") {
    return element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  }
  const view = element.ownerDocument.defaultView;
  if (view === null) {
    return false;
  }
  for (let node: Element | null = element; node !== null; node = node.parentElement) {
    const style = view.getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
      return false;
    }
  }
  return !element.closest("details:not([open]) > :not(summary)");
}

/** The font size an element is drawn at, in pixels, or null when the page can't say. */
function fontPixelsOf(element: Element): number | null {
  const view = element.ownerDocument.defaultView;
  const size =
    view === null ? Number.NaN : Number.parseFloat(view.getComputedStyle(element).fontSize);
  return Number.isFinite(size) ? size : null;
}

/** Whether an element's own words are a price and little else. */
function isPriceElement(element: Element): boolean {
  const words = (element.textContent ?? "").replace(/\s+/g, " ").trim();
  return words.length <= LONGEST_PRICE_TEXT && holdsPrice(words);
}

/** Whether a price is struck out: what it used to cost, not what it costs. */
function isStruckOut(price: Element): boolean {
  const view = price.ownerDocument.defaultView;
  return (
    price.closest("s, del, strike") !== null ||
    view?.getComputedStyle(price).textDecorationLine === "line-through"
  );
}

/** Of several prices, the one a shopper reads as "the price": the largest drawn, then the first. */
function mainPriceOf(prices: readonly Element[]): Element | null {
  let best: Element | null = null;
  let bestPixels = -1;
  for (const price of prices) {
    const pixels = fontPixelsOf(price) ?? 0;
    if (pixels > bestPixels) {
      best = price;
      bestPixels = pixels;
    }
  }
  return best;
}

/** The innermost price elements under a root that a shopper can see, up to `MOST_PRICES_READ`. */
function visiblePricesUnder(root: Element): Element[] {
  const prices = new Set<Element>();
  for (const node of textNodesUnder(root)) {
    if (!namesCurrency(node.data)) {
      continue;
    }
    // "$43.99" is one element; "$" "43" "99" are three, and their parent is the price.
    let element = node.parentElement;
    for (let level = 1; level < PRICE_PART_LEVELS && element !== null; level += 1) {
      if (isPriceElement(element) || element === root) {
        break;
      }
      element = element.parentElement;
    }
    if (
      element !== null &&
      isPriceElement(element) &&
      !isSkipped(element) &&
      !isStruckOut(element) &&
      isVisible(element)
    ) {
      prices.add(element);
      if (prices.size >= MOST_PRICES_READ) {
        break;
      }
    }
  }
  return [...prices];
}

/** The price closest to a notice, when it is near it; null when none is. */
function closestPriceTo(notice: Element, prices: readonly Element[]): Element | null {
  let closest: Element | null = null;
  let closestPixels = NEAR_PRICE_PIXELS;
  for (const price of prices) {
    const distance = distancePixels(notice, price);
    if (distance !== null && distance <= closestPixels) {
      closest = price;
      closestPixels = distance;
    }
  }
  return closest;
}

/**
 * Find the price a notice is about: walking up from the notice, the first ancestor that holds a
 * visible price, and in it the largest one. In a long list of prices only one close to the notice
 * counts, and so at the level of the whole page.
 *
 * @param notice - The notice's element.
 * @returns The price's element, or null when no price is near.
 */
export function priceNear(notice: Element): Element | null {
  let ancestor = parentAcross(notice);
  for (let level = 0; level < PRICE_SEARCH_LEVELS && ancestor !== null; level += 1) {
    const prices = visiblePricesUnder(ancestor);
    if (prices.length > MOST_PRICES_IN_ONE_ORDER) {
      return closestPriceTo(notice, prices);
    }
    if (prices.length > 0) {
      const price = mainPriceOf(prices);
      // A price found only at the body's level counts when it is close; otherwise the notice is
      // about some price on the page, not that one, and the banner says so.
      if (ancestor.tagName !== "BODY" || price === null) {
        return price;
      }
      const distance = distancePixels(notice, price);
      return distance === null || distance <= NEAR_PRICE_PIXELS ? price : null;
    }
    // The page's body is the last place to look; above it is nothing a price could be in.
    ancestor = ancestor.tagName === "BODY" ? null : parentAcross(ancestor);
  }
  return null;
}

/** The distance between two elements' boxes, in pixels, or null when either isn't drawn. */
function distancePixels(first: Element, second: Element): number | null {
  const firstBox = first.getBoundingClientRect();
  const secondBox = second.getBoundingClientRect();
  if (firstBox.height === 0 || secondBox.height === 0) {
    return null;
  }
  const across = Math.max(0, firstBox.left - secondBox.right, secondBox.left - firstBox.right);
  const down = Math.max(0, firstBox.top - secondBox.bottom, secondBox.top - firstBox.bottom);
  return Math.hypot(across, down);
}

/** Where a visible notice is: small print, near its price, or away from it. */
function placementOf(notice: Element, fromTooltip: boolean, price: Element | null): Placement {
  if (fromTooltip || !isVisible(notice)) {
    return "hidden";
  }
  const pixels = fontPixelsOf(notice);
  if (pixels !== null && pixels < SMALL_PRINT_PIXELS) {
    return "small-print";
  }
  if (price === null) {
    return "elsewhere";
  }
  const distance = distancePixels(notice, price);
  return distance === null || distance <= NEAR_PRICE_PIXELS ? "near-price" : "elsewhere";
}

/** Read one candidate block or tooltip into a found notice, or null. */
function noticeOf(element: Element, words: string, fromTooltip: boolean): FoundNotice | null {
  const match = findDisclosure(words);
  if (
    match === null ||
    isSkipped(element) ||
    isWithin(element, QUOTING_ELEMENTS) ||
    isArticle(element.ownerDocument)
  ) {
    return null;
  }
  const price = priceNear(element);
  return { match, element, placement: placementOf(element, fromTooltip, price), price };
}

/** Find the first notice in the text under a root. */
function noticeInText(root: ScanRoot): FoundNotice | null {
  // A cheap test over every word under the root, hidden ones included, before walking it. Spaces
  // are left out of it, since a tag can stand between "personal" and "data".
  if (!NOTICE_WORD.test(root.textContent ?? "")) {
    return null;
  }
  const seenBlocks = new Set<Element>();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (
      parent === null ||
      SKIPPED_TAGS.has(parent.tagName) ||
      !NOTICE_WORD.test(node.nodeValue ?? "")
    ) {
      continue;
    }
    const block = blockOf(parent);
    if (seenBlocks.has(block)) {
      continue;
    }
    seenBlocks.add(block);
    const found = noticeOf(block, wordsOfBlock(block), false);
    if (found !== null) {
      return found;
    }
  }
  return null;
}

/** Find the first notice in a tooltip under a root, the root included. */
function noticeInTooltips(root: ScanRoot): FoundNotice | null {
  const selector = TOOLTIP_ATTRIBUTES.map((attribute) => `[${attribute}]`).join(", ");
  const own = root instanceof Element ? [root] : [];
  for (const element of [...own, ...root.querySelectorAll(selector)]) {
    for (const attribute of TOOLTIP_ATTRIBUTES) {
      const words = element.getAttribute(attribute);
      if (words !== null && mightHoldDisclosure(words)) {
        const found = noticeOf(element, words, true);
        if (found !== null) {
          return found;
        }
      }
    }
  }
  return null;
}

/**
 * Find the first pricing notice under a root, not looking into the shadow roots there.
 *
 * @param root - Where to look: the page's body, an element the page just added, or a shadow root.
 * @returns The notice, or null when there is none.
 */
export function findNotice(root: ScanRoot): FoundNotice | null {
  return isSkipped(root instanceof Element ? root : root.host)
    ? null
    : (noticeInText(root) ?? noticeInTooltips(root));
}

/** Where a line goes: after an element, or inside it at its end. */
export interface LineSpot {
  readonly element: Element;
  readonly place: "after" | "inside";
}

/** Cells and items: a line after one would break its table or list, so it goes inside. */
const HOLDING_TAGS = new Set(["TD", "TH", "LI", "DD", "DT"]);

/** How far up to look for a spot that doesn't squeeze the line beside the price. */
const SPOT_LEVELS = 6;

/** A row with more words than this is a page's layout, not the price's own row. */
const LONGEST_PRICE_ROW_CHARACTERS = 400;

/** Whether an element lays its children side by side. */
function isRow(element: Element): boolean {
  const style = element.ownerDocument.defaultView?.getComputedStyle(element);
  const display = style?.display ?? "";
  return (
    display.includes("grid") ||
    display === "table-row" ||
    (display.includes("flex") && !(style?.flexDirection ?? "").startsWith("column"))
  );
}

/**
 * Find where a line about a price goes: under the price's block, outside any link or button, and
 * under the whole row when the price sits side by side with its label.
 *
 * @param price - The price's element.
 * @returns The spot.
 */
export function lineSpotOf(price: Element): LineSpot {
  let element = blockOf(price.closest("a, button, summary, [role='button']") ?? price);
  for (let level = 0; level < SPOT_LEVELS; level += 1) {
    if (HOLDING_TAGS.has(element.tagName)) {
      return { element, place: "inside" };
    }
    const parent = element.parentElement;
    if (
      parent === null ||
      parent.tagName === "BODY" ||
      !isRow(parent) ||
      (parent.textContent ?? "").length > LONGEST_PRICE_ROW_CHARACTERS
    ) {
      break;
    }
    element = parent;
  }
  return { element, place: "after" };
}
