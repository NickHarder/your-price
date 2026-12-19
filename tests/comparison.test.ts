/**
 * The signed-out check's rule (`src/comparison.ts`): a dollar and 2% at least, confirmed by a second
 * load, and nothing said when a page gave no price.
 */
import { describe, expect, it } from "vitest";

import { comparePrices, dollarsOf } from "../src/comparison.ts";

describe("comparing prices", () => {
  it("says same price only to the cent", () => {
    expect(comparePrices(4399, [4399])).toEqual({ kind: "same", cents: 4399 });
  });

  it("says nothing for a difference under a dollar or under 2%", () => {
    expect(comparePrices(4399, [4349])).toEqual({ kind: "close" });
    // $2 on $199.99 is 1%.
    expect(comparePrices(19999, [19799])).toEqual({ kind: "close" });
  });

  it("asks for a second load before showing a difference", () => {
    expect(comparePrices(4399, [4199])).toEqual({ kind: "confirm" });
  });

  it("shows a difference both loads agree on, either way", () => {
    expect(comparePrices(4399, [4199, 4199])).toEqual({
      kind: "different",
      yourCents: 4399,
      signedOutCents: 4199,
    });
    expect(comparePrices(4199, [4399, 4399])?.kind).toBe("different");
  });

  it("says nothing when the loads disagree or a page gave no price", () => {
    expect(comparePrices(4399, [4199, 4299])).toEqual({ kind: "unknown" });
    expect(comparePrices(4399, [4199, null])).toEqual({ kind: "unknown" });
    expect(comparePrices(null, [4199])).toEqual({ kind: "unknown" });
    expect(comparePrices(4399, [null])).toEqual({ kind: "unknown" });
    expect(comparePrices(0, [4199])).toEqual({ kind: "unknown" });
  });

  it("writes dollars the way a US shop does", () => {
    expect(dollarsOf(4199)).toBe("$41.99");
    expect(dollarsOf(129900)).toBe("$1,299.00");
    expect(dollarsOf(5)).toBe("$0.05");
  });
});
