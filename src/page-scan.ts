/**
 * Finding a pricing notice on a page, where the shop put it, and the price it is about. Reads the
 * DOM and changes nothing.
 *
 * A notice can be plain text, small print, text the page hides until a click (a collapsed section,
 * a closed dialog), or a tooltip in an element's `title` or `aria-label`. Each is read by its
 * block, the nearest element that isn't inline formatting, so a short notice is told apart from a
 * paragraph that quotes the law.
 */
import {
  type DisclosureMatch,
  findDisclosure,
  LONGEST_BLOCK_READ_CHARACTERS,
  mightHoldDisclosure,
} from "./disclosure.ts";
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

/** A price as a shop writes it: "$43.99", "$1,299", "$1299", "US$ 5". */
const MONEY = /\$\s?\d/;

/** More prices than this together are a list of things, and a notice there is about no single one. */
const MOST_PRICES_IN_ONE_ORDER = 12;

/** Enough prices to know a list from an order, so a page of thousands isn't read whole. */
const MOST_PRICES_READ = 60;

/** How far up from "$" to look for the element that holds the whole price. */
const PRICE_PART_LEVELS = 3;

/** An element's own words, at most this long, can be a price; longer is a sentence. */
const LONGEST_PRICE_TEXT = 24;

/**
 * The tag name Your Price's own elements start with, so it never reads its own lines.
 */
export const OWN_TAG_PREFIX = "YOUR-PRICE-";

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
  for (let node: Element | null = element; node !== null; node = node.parentElement) {
    if (SKIPPED_TAGS.has(node.tagName) || node.tagName.startsWith(OWN_TAG_PREFIX)) {
      return true;
    }
  }
  return false;
}

/**
 * A block's words as a person reads them: a space where a line breaks or a block starts, and
 * nothing from scripts or styles. `textContent` alone runs "ALGORITHM<br>USING" together.
 */
function wordsOfBlock(block: Element): string {
  let words = "";
  const walker = block.ownerDocument.createTreeWalker(
    block,
    NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
  );
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node instanceof Element) {
      words += INLINE_TAGS.has(node.tagName) ? "" : " ";
    } else if (node.parentElement === null || !SKIPPED_TAGS.has(node.parentElement.tagName)) {
      words += node.nodeValue ?? "";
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
  return words.length <= LONGEST_PRICE_TEXT && MONEY.test(words);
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
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (!node.nodeValue?.includes("$")) {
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
  let ancestor = notice.parentElement;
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
    ancestor = ancestor.tagName === "BODY" ? null : ancestor.parentElement;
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
    element.closest(QUOTING_ELEMENTS) !== null ||
    isArticle(element.ownerDocument)
  ) {
    return null;
  }
  const price = priceNear(element);
  return { match, element, placement: placementOf(element, fromTooltip, price), price };
}

/** Find the first notice in the text under a root. */
function noticeInText(root: Element): FoundNotice | null {
  // A cheap test over every word under the root, hidden ones included, before walking it. Spaces
  // are left out of it, since a tag can stand between "personal" and "data".
  if (!/personal/i.test(root.textContent ?? "")) {
    return null;
  }
  const seenBlocks = new Set<Element>();
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (
      parent === null ||
      SKIPPED_TAGS.has(parent.tagName) ||
      !/personal/i.test(node.nodeValue ?? "")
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
function noticeInTooltips(root: Element): FoundNotice | null {
  const selector = TOOLTIP_ATTRIBUTES.map((attribute) => `[${attribute}]`).join(", ");
  for (const element of [root, ...root.querySelectorAll(selector)]) {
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
 * Find the first pricing notice under a root.
 *
 * @param root - Where to look: the page's body, or an element the page just added.
 * @returns The notice, or null when there is none.
 */
export function findNotice(root: Element): FoundNotice | null {
  return isSkipped(root) ? null : (noticeInText(root) ?? noticeInTooltips(root));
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
