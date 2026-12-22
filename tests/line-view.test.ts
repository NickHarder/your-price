/**
 * Every sentence Your Price writes (`src/line-view.ts`), checked against the family's rules: plain
 * words, no exclamation marks, never "you're paying more".
 */
import { describe, expect, it } from "vitest";

import {
  bannerText,
  checkLine,
  lastCheckText,
  noticeLine,
  pageView,
  siteLine,
  sitesSummary,
} from "../src/line-view.ts";

describe("the line under a price", () => {
  it("repeats New York's wording and says where the shop put it", () => {
    expect(noticeLine("new-york", "small-print")).toEqual({
      tone: "loud",
      headline: "This price was set by an algorithm using your personal data.",
      detail: "The shop says so in small print.",
    });
  });

  it("is quiet when the shop already put the notice next to the price", () => {
    expect(noticeLine("connecticut", "near-price").tone).toBe("quiet");
  });

  it("says a hidden notice was out of sight", () => {
    expect(noticeLine("similar", "hidden").detail).toBe(
      "The shop’s own notice is on this page, out of sight.",
    );
  });

  it("states both prices, never a verdict", () => {
    const line = checkLine({ kind: "different", yourCents: 4399, signedOutCents: 4199 });
    expect(line?.headline).toBe("Signed out, this shows $41.99. You see $43.99.");
    expect(line?.headline).not.toMatch(/more|overpa|cheat/i);
  });

  it("says same price quietly, and nothing otherwise", () => {
    expect(checkLine({ kind: "same", cents: 4399 })).toEqual({
      tone: "quiet",
      headline: "Same price signed out.",
      detail: null,
    });
    expect(checkLine({ kind: "close" })).toBeNull();
    expect(checkLine({ kind: "unknown" })).toBeNull();
    expect(checkLine({ kind: "confirm" })).toBeNull();
  });

  it("words the banner for the wording the shop used", () => {
    expect(bannerText("new-york")).toBe(
      "This page says a price here was set using your personal data.",
    );
    expect(bannerText("connecticut")).toContain("increased");
  });
});

describe("the popup's words", () => {
  it("tells how the last check went", () => {
    expect(lastCheckText("amazon", "same")).toBe("Last check, Amazon: same price signed out.");
    expect(lastCheckText("walmart", "unreadable")).toBe(
      "Last check, Walmart: the signed-out page wasn’t a product page, so nothing shown.",
    );
  });

  it("lists a site with its date and where the notice was", () => {
    const at = new Date(2026, 11, 19).getTime();
    expect(
      siteLine({
        host: "www.example-eats.com",
        wording: "new-york",
        placement: "hidden",
        firstSeen: at,
        lastSeen: at,
        timesSeen: 3,
      }),
    ).toEqual({ name: "example-eats.com", detail: "Dec 19 · out of sight · 3 times" });
  });

  it("sums up the list", () => {
    expect(sitesSummary(0)).toBe("None yet. New York and the EU make shops say so.");
    expect(sitesSummary(1)).toBe("1 site said it set a price for you.");
    expect(sitesSummary(4)).toBe("4 sites said they set a price for you.");
  });

  it("says what the page in front holds, and names its site on the switch", () => {
    expect(
      pageView({ host: "www.example-eats.com", siteOff: false, notice: "small-print" }),
    ).toEqual({
      text: "This page says a price was set for you, in small print.",
      site: { label: "On example-eats.com", isOn: true },
    });
    expect(pageView({ host: "a.test", siteOff: false, notice: null }).text).toBe(
      "No pricing notice on this page. Not every shop has to give one.",
    );
    expect(pageView({ host: "a.test", siteOff: true, notice: null })).toEqual({
      text: "Off on this site.",
      site: { label: "On a.test", isOn: false },
    });
    expect(pageView(null).site).toBeNull();
  });

  it("never shouts", () => {
    const sentences = [
      bannerText("new-york"),
      sitesSummary(0),
      lastCheckText("walmart", "failed"),
      noticeLine("new-york", "elsewhere").detail ?? "",
    ];
    for (const sentence of sentences) {
      expect(sentence).not.toContain("!");
    }
  });
});
