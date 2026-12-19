/**
 * The list of sites that showed a notice (`src/sites.ts`): newest first, one entry per site,
 * counted, capped, and safe against anything else in storage.
 */
import { describe, expect, it } from "vitest";

import { MOST_SITES_KEPT, siteNameOf, sitesAfter, sitesFrom } from "../src/sites.ts";

describe("the sites list", () => {
  it("adds a site, then counts it again without a second entry", () => {
    const once = sitesAfter([], {
      host: "www.example-eats.com",
      wording: "new-york",
      placement: "small-print",
      at: 1000,
    });
    const twice = sitesAfter(once, {
      host: "www.example-eats.com",
      wording: "new-york",
      placement: "hidden",
      at: 2000,
    });
    expect(twice).toEqual([
      {
        host: "www.example-eats.com",
        wording: "new-york",
        placement: "hidden",
        firstSeen: 1000,
        lastSeen: 2000,
        timesSeen: 2,
      },
    ]);
  });

  it("keeps the newest first and at most the cap", () => {
    let sites = sitesFrom(undefined);
    for (let index = 0; index < MOST_SITES_KEPT + 5; index += 1) {
      sites = sitesAfter(sites, {
        host: `shop${index}.test`,
        wording: "similar",
        placement: "elsewhere",
        at: index,
      });
    }
    expect(sites).toHaveLength(MOST_SITES_KEPT);
    expect(sites[0]?.host).toBe(`shop${MOST_SITES_KEPT + 4}.test`);
  });

  it("reads only real records from storage, newest first", () => {
    const stored = [
      {
        host: "a.test",
        wording: "new-york",
        placement: "near-price",
        firstSeen: 1,
        lastSeen: 1,
        timesSeen: 1,
      },
      {
        host: "b.test",
        wording: "nonsense",
        placement: "near-price",
        firstSeen: 1,
        lastSeen: 1,
        timesSeen: 1,
      },
      "junk",
      {
        host: "c.test",
        wording: "connecticut",
        placement: "hidden",
        firstSeen: 2,
        lastSeen: 5,
        timesSeen: 3,
      },
    ];
    expect(sitesFrom(stored).map((site) => site.host)).toEqual(["c.test", "a.test"]);
    expect(sitesFrom({ not: "a list" })).toEqual([]);
  });

  it("names a site without www", () => {
    expect(siteNameOf("www.ubereats.com")).toBe("ubereats.com");
  });
});
