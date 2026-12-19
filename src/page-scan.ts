/**
 * Finding a pricing notice on a page, where the shop put it, and the price it is about. Reads the
 * DOM and changes nothing.
 *
 * A notice can be plain text, small print, text the page hides until a click (a collapsed section,
 * a closed dialog), or a tooltip in an element's `title` or `aria-label`. Each is read by its
 * block, the nearest element that isn't inline formatting, so a short notice is told apart from a
 * paragraph that quotes the law.
 */
import { type DisclosureMatch, findDisclosure, mightHoldDisclosure } from "./disclosure.ts";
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

/** Attributes that hold a tooltip's words. */
const TOOLTIP_ATTRIBUTES = ["title", "aria-label", "data-tooltip", "data-tip"] as const;

/** Text smaller than this, in pixels, is small print. */
const SMALL_PRINT_PIXELS = 12;

/** How many ancestors up from the notice to look for its price. */
const PRICE_SEARCH_LEVELS = 6;

/** A price this far from the notice, in pixels, is near it; further is "elsewhere". */
const NEAR_PRICE_PIXELS = 200;

/** A price as a shop writes it: "$43.99", "$1,299", "US$ 5". */
const MONEY = /(?:US)?\$\s?\d{1,3}(?:,\d{3})*(?:\.\d{2})?(?!\d)/;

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
  if (isSkipped(element)) {
    return false;
  }
  const words = (element.textContent ?? "").replace(/\s+/g, " ").trim();
  return words.length > 0 && words.length <= LONGEST_PRICE_TEXT && MONEY.test(words);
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

/** The innermost price elements under a root that a shopper can see. */
function visiblePricesUnder(root: Element): Element[] {
  const prices = [...root.querySelectorAll("*")].filter(isPriceElement);
  // Keep the innermost: "$43.99" inside <span class="price"><span>$43.99</span></span> once.
  const innermost = prices.filter(
    (price) => !prices.some((other) => other !== price && price.contains(other)),
  );
  return innermost.filter(isVisible);
}

/**
 * Find the price a notice is about: walking up from the notice, the first ancestor that holds a
 * visible price, and in it the largest one; up to the page's body, where only a close price counts.
 *
 * @param notice - The notice's element.
 * @returns The price's element, or null when no price is near.
 */
export function priceNear(notice: Element): Element | null {
  let ancestor = notice.parentElement;
  for (let level = 0; level < PRICE_SEARCH_LEVELS && ancestor !== null; level += 1) {
    const prices = visiblePricesUnder(ancestor);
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
  if (match === null) {
    return null;
  }
  const price = priceNear(element);
  return { match, element, placement: placementOf(element, fromTooltip, price), price };
}

/**
 * Find the first pricing notice under a root.
 *
 * @param root - Where to look: the page's body, or an element the page just added.
 * @returns The notice, or null when there is none.
 */
export function findNotice(root: Element): FoundNotice | null {
  if (isSkipped(root)) {
    return null;
  }
  // A cheap test over every word under the root, hidden ones included, before walking it.
  const allWords = `${root.textContent ?? ""} ${tooltipWordsUnder(root)}`;
  if (!mightHoldDisclosure(allWords)) {
    return null;
  }
  const seenBlocks = new Set<Element>();
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (parent === null || !mightHoldDisclosure(node.textContent ?? "") || isSkipped(parent)) {
      continue;
    }
    const block = blockOf(parent);
    if (seenBlocks.has(block)) {
      continue;
    }
    seenBlocks.add(block);
    const found = noticeOf(block, block.textContent ?? "", false);
    if (found !== null) {
      return found;
    }
  }
  for (const element of tooltipElementsUnder(root)) {
    for (const attribute of TOOLTIP_ATTRIBUTES) {
      const words = element.getAttribute(attribute);
      if (words !== null && !isSkipped(element)) {
        const found = noticeOf(element, words, true);
        if (found !== null) {
          return found;
        }
      }
    }
  }
  return null;
}

/** The elements under a root, the root included, that carry a tooltip attribute. */
function tooltipElementsUnder(root: Element): Element[] {
  const selector = TOOLTIP_ATTRIBUTES.map((attribute) => `[${attribute}]`).join(", ");
  return [...(root.matches(selector) ? [root] : []), ...root.querySelectorAll(selector)];
}

/** Every tooltip's words under a root, run together. */
function tooltipWordsUnder(root: Element): string {
  return tooltipElementsUnder(root)
    .flatMap((element) =>
      TOOLTIP_ATTRIBUTES.map((attribute) => element.getAttribute(attribute) ?? ""),
    )
    .join(" ");
}
