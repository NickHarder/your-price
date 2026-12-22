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

  it("finds the notice at the end of a shop's long statement", () => {
    const statement = `New York law requires that we make the following disclosure because we use information such as your delivery address: ${"to calculate distance and fees, and your past orders and favorite stores to provide personalized promotions; ".repeat(3)}this price was set by an algorithm using your personal data.`;
    expect(statement.length).toBeGreaterThan(300);
    expect(findDisclosure(statement)?.wording).toBe("new-york");
  });

  it("finds the notice that ends a shop's long statement about its prices", () => {
    const statement = `New York law requires this notice. ${"Our prices can differ in randomized tests, and your delivery address sets fees. ".repeat(5)}Because of this, this price was set by an algorithm using your personal data.`;
    expect(statement.length).toBeGreaterThan(300);
    expect(findDisclosure(statement)?.wording).toBe("new-york");
  });

  it("finds the notice as a sentence of its own in long small print", () => {
    const smallPrint = `${"Fees vary by distance and demand. ".repeat(12)}THIS PRICE WAS SET BY AN ALGORITHM USING YOUR PERSONAL DATA. Terms apply.`;
    expect(smallPrint.length).toBeGreaterThan(300);
    expect(findDisclosure(smallPrint)?.wording).toBe("new-york");
  });

  it("finds the shop's own notice when the shop puts it in quotation marks", () => {
    expect(
      findDisclosure(
        "New York requires us to say: “This price was set by an algorithm using your personal data.”",
      )?.wording,
    ).toBe("new-york");
  });

  it("finds a notice about several prices", () => {
    expect(findDisclosure("These prices were set using your personal data.")?.wording).toBe(
      "similar",
    );
  });

  it("ignores a question or a condition about the wording", () => {
    for (const words of [
      "If this price was set by an algorithm using your personal data, you will see a label.",
      "How do I know whether this price was set by an algorithm using your personal data?",
      "We never say this price was set by an algorithm using your personal data.",
      "Is the price is set using your personal data?",
    ]) {
      expect(findDisclosure(words), words).toBeNull();
    }
  });

  it("ignores the wording in quotation marks with the full stop inside them", () => {
    expect(
      findDisclosure(
        "“This price was set by an algorithm using your personal data.” is the wording",
      ),
    ).toBeNull();
  });

  it("reads a product as a product when its name holds a policy word", () => {
    expect(isPolicyPath("/ip/Hamburger-Helper-Cheeseburger/10450114")).toBe(false);
    expect(isPolicyPath("/books/self-help-classics")).toBe(false);
    expect(isPolicyPath("/ip/Air-Conditioners/1")).toBe(false);
    expect(isPolicyPath("/store/pricing-policy")).toBe(false);
    expect(isPolicyPath("/terms-of-use.html")).toBe(true);
    expect(isPolicyPath("/en-us/help-center/")).toBe(true);
  });

  it("knows policy pages", () => {
    expect(isPolicyPath("/legal/privacy-policy")).toBe(true);
    expect(isPolicyPath("/help/article/123")).toBe(true);
    expect(isPolicyPath("/store/checkout")).toBe(false);
    expect(isPolicyPath("/dp/B00I8G7PVK")).toBe(false);
  });
});

describe("a notice given, and one only mentioned", () => {
  const N = "THIS PRICE WAS SET BY AN ALGORITHM USING YOUR PERSONAL DATA";

  it.each([
    `${N}`,
    `* ${N}`,
    `Note: ${N}.`,
    `Total $43.99 ${N}`,
    `NY: ${N}`,
    `New York residents: ${N}`,
    `Notice for New York customers: ${N}.`,
    `Delivery fee $1.99. ${N}. Terms apply.`,
    `Fees vary. New York law requires us to say: ${N}`,
    `This price was set by an algorithm using your personal data. Learn more`,
    `${N} Learn more`,
    `${N} ⓘ`,
    `This price was set by an algorithm using your personal data, as required by New York law.`,
    `Required by New York law: ${N}`,
    `Pursuant to New York law, we tell you: ${N}`,
    `¶ Place order ¶ ${N} ¶ OK`,
    `This price was set ¶ by an algorithm using your personal data`,
  ])("finds: %s", (words) => {
    expect(findDisclosure(words)).not.toBeNull();
  });

  it.each([
    `New York now requires businesses to display: ${N}.`,
    `Retailers have to show the label ${N} near the price.`,
    `Look for ${N} at checkout.`,
    `${N} is the new label New Yorkers will see online.`,
    `The law's label reads: ${N}`,
    `What does ${N} mean?`,
    `Instacart shoppers in New York now see ${N}, and many are upset.`,
    `Have you seen ${N} on your DoorDash order?`,
    `Why does it say this price was set by an algorithm using your personal data`,
    `Shoppers were told that the price was set using their personal data. The price was increased using personal data, critics say.`,
    `Our prices are set using personal data analysis tools sold to retailers.`,
    `We built software so your prices are adjusted based on personal data`,
  ])("passes over: %s", (words) => {
    expect(findDisclosure(words)).toBeNull();
  });
});
