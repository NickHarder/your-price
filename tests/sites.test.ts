/**
 * The list of sites that showed a notice (`src/sites.ts`): newest first, one entry per site,
 * counted, capped, and safe against anything else in storage.
 */
import { describe, expect, it } from "vitest";

import {
  MOST_SITES_KEPT,
  siteNameOf,
  sitesAfter,
  sitesFrom,
  verifiedNoticeSighting,
} from "../src/sites.ts";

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

describe("verifiedNoticeSighting", () => {
  const runtimeId = "extension-id";

  it("rejects messages whose sender id does not match this extension", () => {
    expect(
      verifiedNoticeSighting(
        {
          type: "notice-seen",
          wording: "new-york",
          placement: "near-price",
          siteHost: "shop.example",
        },
        {
          id: "other-extension-id",
          frameId: 0,
          url: "https://shop.example/product",
          tab: { url: "https://shop.example/product", incognito: false },
        },
        runtimeId,
      ),
    ).toBeNull();
  });

  it("derives the host from sender.url for top-frame messages", () => {
    expect(
      verifiedNoticeSighting(
        {
          type: "notice-seen",
          wording: "new-york",
          placement: "near-price",
          siteHost: "ignored.example",
        },
        {
          id: runtimeId,
          frameId: 0,
          url: "https://shop.example/product?id=1",
          tab: { url: "https://other.example/page", incognito: false },
        },
        runtimeId,
      ),
    ).toEqual({
      host: "shop.example",
      wording: "new-york",
      placement: "near-price",
    });
  });

  it("ignores message.siteHost and derives host from sender.tab.url for child frames", () => {
    expect(
      verifiedNoticeSighting(
        {
          type: "notice-seen",
          wording: "connecticut",
          placement: "small-print",
          siteHost: "poisoned.example",
        },
        {
          id: runtimeId,
          frameId: 4,
          url: "https://checkout-widget.example/embed",
          tab: { url: "https://shop.example/checkout", incognito: false },
        },
        runtimeId,
      ),
    ).toEqual({
      host: "shop.example",
      wording: "connecticut",
      placement: "small-print",
    });
  });

  it("rejects private windows, missing or non-HTTP(S) URLs, and invalid payloads", () => {
    const validMessage = {
      type: "notice-seen",
      wording: "similar",
      placement: "elsewhere",
      siteHost: "shop.example",
    };

    expect(
      verifiedNoticeSighting(
        validMessage,
        {
          id: runtimeId,
          frameId: 0,
          url: "https://shop.example/item",
          tab: { url: "https://shop.example/item", incognito: true },
        },
        runtimeId,
      ),
    ).toBeNull();

    expect(
      verifiedNoticeSighting(
        validMessage,
        {
          id: runtimeId,
          frameId: 0,
          url: "https://shop.example/item",
          tab: { url: "https://shop.example/item" },
        },
        runtimeId,
      ),
    ).toBeNull();

    for (const badUrl of [
      undefined,
      "chrome-extension://abcdefghijklmnop/popup.html",
      "about:blank",
      "javascript:alert(1)",
    ]) {
      expect(
        verifiedNoticeSighting(
          validMessage,
          {
            id: runtimeId,
            frameId: 0,
            url: badUrl,
            tab: { url: badUrl, incognito: false },
          },
          runtimeId,
        ),
      ).toBeNull();
    }

    expect(
      verifiedNoticeSighting(
        validMessage,
        {
          id: runtimeId,
          frameId: 4,
          url: "https://widget.example/frame",
          tab: { incognito: false },
        },
        runtimeId,
      ),
    ).toBeNull();

    expect(
      verifiedNoticeSighting(
        {
          type: "notice-seen",
          wording: "not-a-wording",
          placement: "near-price",
        },
        {
          id: runtimeId,
          frameId: 0,
          url: "https://shop.example/item",
          tab: { url: "https://shop.example/item", incognito: false },
        },
        runtimeId,
      ),
    ).toBeNull();

    expect(
      verifiedNoticeSighting(
        {
          type: "notice-seen",
          wording: "new-york",
          placement: "not-a-placement",
        },
        {
          id: runtimeId,
          frameId: 0,
          url: "https://shop.example/item",
          tab: { url: "https://shop.example/item", incognito: false },
        },
        runtimeId,
      ),
    ).toBeNull();
  });
});
