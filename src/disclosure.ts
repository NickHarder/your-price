/**
 * The notices a shop must show when it prices you with your personal data, and how to tell a real
 * notice from a page that only quotes the law. Pure: no DOM, no `chrome`.
 *
 * - New York, General Business Law § 349-a, since November 10, 2025: "THIS PRICE WAS SET BY AN
 *   ALGORITHM USING YOUR PERSONAL DATA", at, near and at the same time as the price.
 * - Connecticut, Public Act 26-130, from July 1, 2027: "THIS PRICE WAS INCREASED USING YOUR
 *   PERSONAL DATA", or substantially similar words.
 * - The European Union's notice, in six languages, is in `automated-pricing.ts`.
 *
 * A new state's wording is one more entry in `EXACT_WORDINGS`.
 */
import { findAutomatedPricing } from "./automated-pricing.ts";

/** Which wording a notice used. */
export type Wording = "new-york" | "connecticut" | "similar" | "automated";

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
  /\b(?:this|these|the|your|our) (?:prices?|fares?|rates?)\b[^.!?¶]{0,40}?\b(?:was|is|were|are|has been|have been)\s+(?:set|increased|raised|personali[sz]ed|determined|calculated|adjusted)\b[^.!?¶]{0,50}?\b(?:using|based on|with|from)\s+(?:your\s+)?personal\s+(?:data|information)\b/;

/**
 * Words that keep a sentence from being a notice: "we never set your price using your personal
 * data", "if this price was set by an algorithm using your personal data, you'll see a label".
 */
const NOT_A_NOTICE =
  /\b(?:not|never|no|don't|doesn't|won't|isn't|wasn't|without|if|whether|unless|when|may|might|could)\b/;

/**
 * The shop speaking of its own duty: "New York law requires that we make the following
 * disclosure". What follows is the notice, quoted or not, however long the block.
 */
const SHOP_DISCLOSES =
  /\brequires (?:that )?(?:us|we)\b|\bwe (?:must|make|are required to|have to|are making)\b[^.!?]{0,40}\b(?:disclos\w+|notice|statement|tell you)/;

/** The shop speaking for itself, in a statement that ends in the notice. */
const SHOP_SPEAKS = /\b(?:we|us|our)\b/;

/**
 * Words of someone telling what a shop or a law says: "the label reads:", "businesses must
 * display", "shoppers now see". After them the notice is reported, not given.
 */
const REPORTS =
  /\b(?:reads?|says?|said|sees?|saw|seen|look|spotted|noticed|found|display(?:s|ed)?|show(?:s|n|ed)?|states?|stated|label(?:s|led|ed)?|words?|wording|language|phrase|messages?|disclos(?:e|es|ed)|means?|called)\b/;

/** What can stand between the start of a sentence and a notice: marks, and a price. */
const NOTICE_START = /^[\s*•|–\d.,$€£-]*$/;

/** A short lead to a notice: "Note:", "New York residents:", "Total $43". */
const NOTICE_LEAD = /^[^.!?¶]{1,60}(?::|\$\s?[\d,]+)\s*$/;

/** What can follow a notice: the end, a mark, or a link that tells more or closes it. */
const NOTICE_TAIL =
  /^\s*(?:$|[.!*¶ⓘ×(|•–-]|(?:learn|read|see|find|more|details?|info|why|about|privacy|terms|close|dismiss|ok|okay|got it)\b|,? ?(?:as )?(?:required|pursuant)\b)/;

/**
 * Stands between two blocks' words in a text, where a person sees a new line or a button: a
 * sentence ends there whether or not it has a full stop.
 */
export const BLOCK_MARK = "¶";

/** A notice in words of the shop's own is a short line; in a longer block only the law's words count. */
export const LONGEST_NOTICE_BLOCK_CHARACTERS = 300;

/** A block longer than this is a whole page's text, not small print, and isn't read. */
export const LONGEST_BLOCK_READ_CHARACTERS = 2000;

/** Quotation marks, folded: a notice inside them is being quoted, not given. */
const QUOTE_MARKS = new Set(['"', "'", "«", "»"]);

/** Marks that can stand between a notice and the quotation mark round it. */
const SENTENCE_MARKS = /[\s.,:;!]/;

/**
 * Words that, alone in one part of an address, name a page that explains policy, in the languages
 * the notices are read in.
 */
const POLICY_WORDS = new Set(
  (
    "privacy terms legal policy policies conditions disclosure disclosures tos faq faqs help " +
    "datenschutz datenschutzerklaerung agb impressum widerruf hilfe " +
    "confidentialite cgv cgu mentions legales aide " +
    "privacidad condiciones terminos aviso ayuda " +
    "condizioni termini informativa aiuto " +
    "voorwaarden privacybeleid privacyverklaring"
  ).split(" "),
);

/** Words that go with them: "terms-of-use", "help-center", "cookie-policy". */
const POLICY_FILLER_WORDS = new Set(
  (
    "and of use service services center centre our your cookie cookies data notice statement sale support us en html htm " +
    "de fr es it nl und et y e la le les generales generale general vente utilisation politique " +
    "politica uso venta vendita generali algemene"
  ).split(" "),
);

/** A cheap first test: a block without these words can't hold a notice. */
const NOTICE_WORDS = /personal\s+(?:data|information)|automat/i;

/**
 * The one word every notice holds, in every language it is read in: "personal data",
 * "personalised", "personnalisé", "gepersonaliseerd". The quickest test of a page's text.
 */
export const NOTICE_WORD = /personn?al/i;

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
 * @returns True when the text mentions personal data, or something automated and personal.
 */
export function mightHoldDisclosure(text: string): boolean {
  return NOTICE_WORD.test(text) && NOTICE_WORDS.test(text);
}

/** The first character beside a notice that isn't a space or a sentence mark, or "". */
function characterBeside(folded: string, position: number, step: 1 | -1): string {
  for (let index = position; index >= 0 && index < folded.length; index += step) {
    const character = folded.charAt(index);
    if (!SENTENCE_MARKS.test(character)) {
      return character;
    }
  }
  return "";
}

/**
 * Whether the words between start and end are given as a notice, rather than talked about. The
 * law's own words can end a statement of the shop's; words close to them must start a sentence.
 */
function isGiven(folded: string, start: number, end: number, isLawsWords: boolean): boolean {
  const before = folded.slice(0, start);
  const after = folded.slice(end).trimStart().charAt(0);
  if (after === "?" || !NOTICE_TAIL.test(folded.slice(end))) {
    return false;
  }
  if (SHOP_DISCLOSES.test(before)) {
    return true;
  }
  const quoted =
    QUOTE_MARKS.has(characterBeside(folded, start - 1, -1)) ||
    QUOTE_MARKS.has(characterBeside(folded, end, 1));
  const sentenceStart =
    Math.max(...[".", "!", "?", BLOCK_MARK].map((mark) => before.lastIndexOf(mark))) + 1;
  if (quoted || NOT_A_NOTICE.test(folded.slice(sentenceStart, end))) {
    return false;
  }
  const lead = before.slice(sentenceStart);
  if (NOTICE_START.test(lead)) {
    return true;
  }
  return (
    !REPORTS.test(lead) && (NOTICE_LEAD.test(lead) || (isLawsWords && SHOP_SPEAKS.test(before)))
  );
}

/**
 * Find a pricing notice in one block of a page: a line that gives the notice, not a paragraph that
 * talks about it.
 *
 * @param blockText - The words of one block: a paragraph, a list item, a banner, a tooltip; with
 *   `BLOCK_MARK` between the blocks inside it.
 * @returns The notice, or null when the block gives none.
 */
export function findDisclosure(blockText: string): DisclosureMatch | null {
  // A notice can itself be split over blocks, so its words are read without the marks too.
  return (
    disclosureIn(blockText) ??
    (blockText.includes(BLOCK_MARK) ? disclosureIn(blockText.replaceAll(BLOCK_MARK, " ")) : null)
  );
}

/** Find a pricing notice in a text, its block marks read as the ends of sentences. */
function disclosureIn(blockText: string): DisclosureMatch | null {
  if (blockText.length > LONGEST_BLOCK_READ_CHARACTERS * 4 || !mightHoldDisclosure(blockText)) {
    return null;
  }
  const folded = foldText(blockText);
  if (folded.length > LONGEST_BLOCK_READ_CHARACTERS) {
    return null;
  }
  for (const { wording, words } of EXACT_WORDINGS) {
    for (
      let start = folded.indexOf(words);
      start !== -1;
      start = folded.indexOf(words, start + 1)
    ) {
      const end = start + words.length;
      if (isGiven(folded, start, end, true)) {
        return { wording, start, end };
      }
    }
  }
  const automated = findAutomatedPricing(folded);
  if (automated !== null) {
    return { wording: "automated", ...automated };
  }
  const similar = SIMILAR_WORDING.exec(folded);
  if (similar === null || folded.length > LONGEST_NOTICE_BLOCK_CHARACTERS) {
    return null;
  }
  const end = similar.index + similar[0].length;
  return isGiven(folded, similar.index, end, false)
    ? { wording: "similar", start: similar.index, end }
    : null;
}

/**
 * Whether a page's address is a policy page, where the notice is explained rather than given. A
 * product whose name holds one of the words ("Hamburger-Helper", "self-help-book") is not one, and
 * nor is a shop's "pricing-policy" page, which can be where it puts the notice.
 *
 * @param pathname - The address's path.
 * @returns True for privacy, terms, legal, help and similar pages.
 */
export function isPolicyPath(pathname: string): boolean {
  return pathname
    .toLowerCase()
    .split("/")
    .some((part) => {
      const words = part.split(/[-_.]/).filter((word) => word !== "");
      return (
        words.some((word) => POLICY_WORDS.has(word)) &&
        words.every((word) => POLICY_WORDS.has(word) || POLICY_FILLER_WORDS.has(word))
      );
    });
}
