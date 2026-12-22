/** Prices in the currencies and formats shops use (`src/money.ts`). */
import { describe, expect, it } from "vitest";

import { holdsPrice, isOtherCurrency, namesCurrency } from "../src/money.ts";

describe("prices", () => {
  it.each([
    "$43.99",
    "US$ 5",
    "$1,299",
    "12,99 €",
    "€12.99",
    "£7",
    "CHF 20.-",
    "20,- €",
    "199 kr",
    "49,90 zł",
    "1 299,00 Kč",
    "EUR 9,50",
    "9.50EUR",
    "¥1200",
    "₹499",
  ])("reads %s", (words) => {
    expect(holdsPrice(words)).toBe(true);
    expect(namesCurrency(words)).toBe(true);
  });

  it.each(["43.99", "5 left", "24 krone", "3 leisure bags", "Size 12", "20 Euros"])(
    "reads no price in %s",
    (words) => {
      expect(holdsPrice(words)).toBe(false);
    },
  );

  it("tells US dollars from the rest", () => {
    for (const words of ["CAD 30.00", "C$30", "CA$ 30", "A$30.00", "MX$450", "12,99 €", "£7"]) {
      expect(isOtherCurrency(words), words).toBe(true);
    }
    for (const words of ["$30", "US$30", "USD 30", "Now $84.00", "Price$84.00", "out of stock"]) {
      expect(isOtherCurrency(words), words).toBe(false);
    }
  });
});
