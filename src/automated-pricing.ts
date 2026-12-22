/**
 * The notice European Union law requires, in six languages, and how to tell it from a page that
 * explains the law. Pure.
 *
 * Directive 2011/83/EU, Article 6(1)(ea), in force since May 28, 2022: a shop selling at a distance
 * must say, where it applies, "that the price was personalised on the basis of automated
 * decision-making". The law sets no exact words, so each language has the directive's own words and
 * the order a sentence can put them in. Terms pages and articles repeat them inside longer
 * sentences ("we tell you if...", "shops must say that..."), so only a sentence that starts with
 * the price counts.
 */

/** One language's notice: a whole sentence's start, and the words that keep it from being one. */
interface LanguageNotice {
  readonly sentence: RegExp;
  readonly hedge: RegExp;
}

/** What can stand before the sentence: the price itself, "* ", "Note:", "Hinweis:". */
const LEAD = String.raw`^[\s\d,$€£*•|–-]*(?:\p{L}+(?: \p{L}+)?\s?:\s*)?`;

/** The rest of one sentence, up to some length. */
const WITHIN = "[^.!?¶]{0,80}?";

/** Build one language's sentence from its price words and the two orders of the rest. */
function sentenceOf(price: string, personalized: string, automated: string): RegExp {
  return new RegExp(
    `${LEAD}(?:${price})(?!\\p{L})${WITHIN}(?:${personalized}${WITHIN}${automated}|${automated}${WITHIN}${personalized})`,
    "u",
  );
}

/** Words that keep a sentence from being a notice, as whole words. */
function hedgeOf(words: string): RegExp {
  return new RegExp(`(?<!\\p{L})(?:${words})(?!\\p{L})`, "u");
}

/** Every language's notice, in folded text. */
const NOTICES: readonly LanguageNotice[] = [
  {
    sentence: sentenceOf(
      "(?:this|the|your|our) (?:price|prices|fare|fares|rate|rates|offer)",
      "personali[sz]ed",
      "(?:automated|automatic) (?:decision|processing|profiling)",
    ),
    hedge: hedgeOf(
      "not|never|no|don't|doesn't|isn't|wasn't|without|if|whether|unless|when|where|may|might|can|could|must|should",
    ),
  },
  {
    sentence: sentenceOf(
      "(?:dieser|der|ihr|dein|unser|diese|die|ihre|unsere) preise?",
      "personalisiert",
      "(?:automatisierte[rn]? entscheidung|automatisierte[rn]? verarbeitung)",
    ),
    hedge: hedgeOf(
      "nicht|kein|keine|keiner|nie|wenn|falls|sofern|ob|kann|können|könnte|könnten|muss|müssen|gegebenenfalls",
    ),
  },
  {
    sentence: sentenceOf(
      "(?:ce|le|votre|notre|ces|les|vos|nos) prix",
      "personnalisés?",
      "(?:décisions? automatisées?|décisionnel automatisé|traitement automatisé)",
    ),
    hedge: hedgeOf(
      "ne|pas|jamais|si|lorsque|quand|peut|peuvent|pourrait|pourraient|doit|doivent|cas échéant",
    ),
  },
  {
    sentence: sentenceOf(
      "(?:este|el|su|tu|nuestro|estos|los|sus|tus|nuestros) precios?",
      "personalizados?",
      "(?:decisiones automatizadas?|decisión automatizada|tratamiento automatizado)",
    ),
    hedge: hedgeOf(
      "no|nunca|si|cuando|puede|pueden|podría|podrían|debe|deben|cuando proceda|en su caso",
    ),
  },
  {
    sentence: sentenceOf(
      "(?:questo|il|il tuo|il suo|il nostro|questi|i|i nostri) prezz[oi]",
      "personalizzat[oi]",
      "(?:decisionale automatizzato|decisionali automatizzati|decisioni automatizzate|trattamento automatizzato)",
    ),
    hedge: hedgeOf("non|mai|se|quando|può|possono|potrebbe|potrebbero|deve|devono|se applicabile"),
  },
  {
    sentence: sentenceOf(
      "(?:deze|de|uw|je|jouw|onze) (?:prijs|prijzen)",
      "gepersonaliseerd",
      "geautomatiseerde (?:besluitvorming|beslissing|verwerking)",
    ),
    hedge: hedgeOf(
      "niet|geen|nooit|als|indien|wanneer|of|kan|kunnen|zou|zouden|moet|moeten|eventueel",
    ),
  },
];

/** What is left of a notice's sentence: a few words, not a clause on who said it. */
const SENTENCE_REST = /^[^,;:]{0,40}$/;

/** One sentence of a folded text and where it starts. */
interface Sentence {
  readonly words: string;
  readonly start: number;
}

/** Cut a folded text into sentences, each with its closing mark; a block's end closes one too. */
function sentencesOf(folded: string): Sentence[] {
  return [...folded.matchAll(/[^.!?¶]+[.!?]*/g)].map((match) => ({
    words: match[0],
    start: match.index,
  }));
}

/**
 * Find the European Union's notice in a folded text.
 *
 * @param folded - The words of one block, folded by `foldText`.
 * @returns Where the sentence that gives it starts and ends, or null when none does.
 */
export function findAutomatedPricing(
  folded: string,
): { readonly start: number; readonly end: number } | null {
  if (!folded.includes("automat")) {
    return null;
  }
  for (const { words, start } of sentencesOf(folded)) {
    const isNotice =
      !words.trimEnd().endsWith("?") &&
      !/["«»]/.test(words) &&
      NOTICES.some(({ sentence, hedge }) => {
        const said = sentence.exec(words);
        return (
          said !== null && !hedge.test(words) && SENTENCE_REST.test(words.slice(said[0].length))
        );
      });
    if (isNotice) {
      return { start, end: start + words.length };
    }
  }
  return null;
}
