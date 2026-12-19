/**
 * The notices a shop must show when it prices you with your personal data, and how to tell a real
 * notice from a page that only quotes the law. Pure: no DOM, no `chrome`.
 *
 * - New York, General Business Law § 349-a, since November 10, 2025: "THIS PRICE WAS SET BY AN
 *   ALGORITHM USING YOUR PERSONAL DATA", at, near and at the same time as the price.
 * - Connecticut, Public Act 26-130, from July 1, 2027: "THIS PRICE WAS INCREASED USING YOUR
 *   PERSONAL DATA", or substantially similar words.
 *
 * A new state's wording is one more entry in `EXACT_WORDINGS`.
 */

/** Which wording a notice used. */
export type Wording = "new-york" | "connecticut" | "similar";

/** A notice found in a block of text. */
export interface DisclosureMatch {
  readonly wording: Wording;
  /** Where the notice starts and ends in the folded text. */
  readonly start: number;
  readonly end: number;
}

/** The exact wordings the laws require, folded (lower case, one space). */
const EXACT_WORDINGS: readonly { readonly wording: Wording; readonly words: string }[] = [
  { wording: "new-york", words: "this price was set by an algorithm using your personal data" },
  { wording: "connecticut", words: "this price was increased using your personal data" },
];

/**
 * Wordings close to the laws' own: a price, a verb that says it was set or changed, and the
 * person's own data, within one sentence.
 */
const SIMILAR_WORDING =
  /\b(?:this|the|your) price\b[^.!?]{0,40}?\b(?:was|is|has been)\s+(?:set|increased|raised|personali[sz]ed|determined|calculated|adjusted)\b[^.!?]{0,50}?\b(?:using|based on|with|from)\s+(?:your\s+)?personal\s+(?:data|information)\b/;

/** Words that turn a notice into its opposite: "we never set your price using your personal data". */
const NEGATION = /\b(?:not|never|no|don't|doesn't|won't|isn't|wasn't|without)\b/;

/** A notice is a short line; a block longer than this is prose that talks about the law. */
export const LONGEST_NOTICE_BLOCK_CHARACTERS = 300;

/** Quotation marks, folded: a notice inside them is being quoted, not given. */
const QUOTE_MARKS = new Set(['"', "'", "«", "»"]);

/** Addresses whose pages explain policy rather than sell: privacy, terms, legal. */
const POLICY_PATH =
  /(?:privacy|terms|legal|polic(?:y|ies)|conditions|disclosures?|\btos\b|faq|help)/i;

/** A cheap first test: a block without these words can't hold a notice. */
const PERSONAL_DATA = /personal\s+(?:data|information)/i;

/**
 * Fold text the way the matchers read it: lower case, curly quotes made straight, every run of
 * spaces one space, ends trimmed.
 *
 * @param text - Any text.
 * @returns The folded text.
 */
export function foldText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019\u201b\u2032]/g, "'")
    .replace(/[\u201c\u201d\u201e\u2033]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Whether a text could hold a notice at all; a quick test before the real one.
 *
 * @param text - Any text.
 * @returns True when the text mentions personal data.
 */
export function mightHoldDisclosure(text: string): boolean {
  return PERSONAL_DATA.test(text);
}

/** Whether the folded text quotes the words between start and end. */
function isQuoted(folded: string, start: number, end: number): boolean {
  const before = folded
    .slice(Math.max(0, start - 2), start)
    .trim()
    .slice(-1);
  const after = folded
    .slice(end, end + 2)
    .trim()
    .slice(0, 1);
  return QUOTE_MARKS.has(before) || QUOTE_MARKS.has(after);
}

/**
 * Find a pricing notice in one block of a page: a short line that gives the notice, not a
 * paragraph that quotes it.
 *
 * @param blockText - The words of one block: a paragraph, a list item, a banner, a tooltip.
 * @returns The notice, or null when the block gives none.
 */
export function findDisclosure(blockText: string): DisclosureMatch | null {
  if (!mightHoldDisclosure(blockText)) {
    return null;
  }
  const folded = foldText(blockText);
  if (folded.length > LONGEST_NOTICE_BLOCK_CHARACTERS) {
    return null;
  }
  for (const { wording, words } of EXACT_WORDINGS) {
    const start = folded.indexOf(words);
    if (start !== -1) {
      const end = start + words.length;
      return isQuoted(folded, start, end) ? null : { wording, start, end };
    }
  }
  const similar = SIMILAR_WORDING.exec(folded);
  if (similar === null || NEGATION.test(similar[0])) {
    return null;
  }
  const end = similar.index + similar[0].length;
  return isQuoted(folded, similar.index, end)
    ? null
    : { wording: "similar", start: similar.index, end };
}

/**
 * Whether a page's address is a policy page, where the notice is explained rather than given.
 *
 * @param pathname - The address's path.
 * @returns True for privacy, terms, legal, help and similar pages.
 */
export function isPolicyPath(pathname: string): boolean {
  return POLICY_PATH.test(pathname);
}
