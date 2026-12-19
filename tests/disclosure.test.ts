/**
 * Finding pricing notices in a block of text (`src/disclosure.ts`): the laws' wordings in any case
 * and spacing, close wordings, and the pages and paragraphs that only talk about the law.
 */
import { describe, expect, it } from "vitest";

import { findDisclosure, foldText, isPolicyPath, mightHoldDisclosure } from "../src/disclosure.ts";

describe("pricing notices", () => {
  it("finds New York's wording, in capitals as the law prints it", () => {
    expect(
      findDisclosure("THIS PRICE WAS SET BY AN ALGORITHM USING YOUR PERSONAL DATA")?.wording,
    ).toBe("new-york");
  });

  it("finds it in sentence case, across line breaks, with a link after it", () => {
    expect(
      findDisclosure("This price was set by an\n  algorithm using your personal data. Learn more")
        ?.wording,
    ).toBe("new-york");
  });

  it("finds Connecticut's wording", () => {
    expect(findDisclosure("This price was increased using your personal data.")?.wording).toBe(
      "connecticut",
    );
  });

  it("finds wordings close to the laws'", () => {
    expect(
      findDisclosure("Your price was personalized based on your personal information.")?.wording,
    ).toBe("similar");
    expect(findDisclosure("This price is determined with personal data")?.wording).toBe("similar");
  });

  it("ignores a notice that says the opposite", () => {
    expect(findDisclosure("Your price is never set using your personal data.")).toBeNull();
    expect(findDisclosure("This price was not set using your personal data.")).toBeNull();
  });

  it("ignores the wording in quotation marks, as an article quotes it", () => {
    expect(
      findDisclosure(
        "Shops must say “This price was set by an algorithm using your personal data”.",
      ),
    ).toBeNull();
    expect(
      findDisclosure('"THIS PRICE WAS SET BY AN ALGORITHM USING YOUR PERSONAL DATA"'),
    ).toBeNull();
  });

  it("ignores a long paragraph that talks about the law", () => {
    const paragraph = `${"New York's new law covers online retailers and delivery apps. ".repeat(4)}This price was set by an algorithm using your personal data is the required wording, and fines are $1,000.`;
    expect(paragraph.length).toBeGreaterThan(300);
    expect(findDisclosure(paragraph)).toBeNull();
  });

  it("ignores text about personal data that isn't about a price", () => {
    expect(findDisclosure("We use your personal data to improve our services.")).toBeNull();
    expect(findDisclosure("Free shipping on orders over $35")).toBeNull();
  });

  it("says where the notice is in the folded text", () => {
    const match = findDisclosure("Note: this price was increased using your personal data");
    expect(match).toEqual({ wording: "connecticut", start: 6, end: 55 });
  });

  it("tests quickly for a block that could hold one", () => {
    expect(mightHoldDisclosure("using your Personal   Data")).toBe(true);
    expect(mightHoldDisclosure("$43.99")).toBe(false);
  });

  it("folds curly quotes and spaces", () => {
    expect(foldText("  It’s “HERE”\n now ")).toBe('it\'s "here" now');
  });

  it("knows policy pages", () => {
    expect(isPolicyPath("/legal/privacy-policy")).toBe(true);
    expect(isPolicyPath("/help/article/123")).toBe(true);
    expect(isPolicyPath("/store/checkout")).toBe(false);
    expect(isPolicyPath("/dp/B00I8G7PVK")).toBe(false);
  });
});
