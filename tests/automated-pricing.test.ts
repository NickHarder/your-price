/**
 * The European Union's notice (`src/automated-pricing.ts`): given, in six languages, and only
 * talked about.
 */
import { describe, expect, it } from "vitest";

import { findDisclosure, isPolicyPath, mightHoldDisclosure } from "../src/disclosure.ts";

describe("the European Union's notice", () => {
  it.each([
    "The price was personalised on the basis of automated decision-making.",
    "This price has been personalized for you using automated decision-making",
    "€12.99 * Note: your price was personalised based on automated processing.",
    "Der Preis wurde auf der Grundlage einer automatisierten Entscheidungsfindung personalisiert.",
    "Hinweis: Dieser Preis wurde personalisiert, auf Basis einer automatisierten Entscheidungsfindung.",
    "Le prix a été personnalisé sur la base d’une prise de décision automatisée.",
    "El precio ha sido personalizado sobre la base de una toma de decisiones automatizada.",
    "Il prezzo è stato personalizzato sulla base di un processo decisionale automatizzato.",
    "De prijs is gepersonaliseerd op basis van geautomatiseerde besluitvorming.",
    "Deze prijs is op basis van geautomatiseerde besluitvorming gepersonaliseerd.",
  ])("reads: %s", (notice) => {
    expect(mightHoldDisclosure(notice)).toBe(true);
    expect(findDisclosure(notice)?.wording).toBe("automated");
  });

  it.each([
    "The price was not personalised on the basis of automated decision-making.",
    "The price may be personalised on the basis of automated decision-making.",
    "Shops must say that the price was personalised on the basis of automated decision-making.",
    "Where applicable, the price was personalised on the basis of automated decision-making.",
    "The price was personalised on the basis of automated decision-making, the regulator found.",
    "Was the price personalised on the basis of automated decision-making?",
    "This price was personalised on the basis of automated decision-making?",
    "Wir informieren Sie, wenn der Preis auf der Grundlage einer automatisierten Entscheidungsfindung personalisiert wurde.",
    "Der Preis wurde nicht auf der Grundlage einer automatisierten Entscheidungsfindung personalisiert.",
    "Le prix n’a pas été personnalisé sur la base d’une prise de décision automatisée.",
    "Cuando proceda, que el precio ha sido personalizado sobre la base de una toma de decisiones automatizada.",
    "L’informazione che il prezzo è stato personalizzato sulla base di un processo decisionale automatizzato.",
    "De prijs is niet gepersonaliseerd op basis van geautomatiseerde besluitvorming.",
    "Personalised recommendations use automated decision-making. This price includes tax.",
    "« Le prix a été personnalisé sur la base d’une prise de décision automatisée »",
  ])("passes over: %s", (words) => {
    expect(findDisclosure(words)).toBeNull();
  });

  it("knows the policy pages of those languages, and not products", () => {
    for (const path of [
      "/datenschutz",
      "/de/agb.html",
      "/politique-de-confidentialite",
      "/mentions-legales",
      "/condiciones-generales",
      "/algemene-voorwaarden",
    ]) {
      expect(isPolicyPath(path), path).toBe(true);
    }
    for (const path of ["/de/preise", "/fr/panier", "/la-hilfe-lampe", "/de", "/en/de/la"]) {
      expect(isPolicyPath(path), path).toBe(false);
    }
  });
});
