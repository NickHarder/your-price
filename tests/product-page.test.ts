// @vitest-environment happy-dom
/**
 * Reading product pages (`src/product-page.ts`) and the one address the service worker will load
 * signed out (`src/signed-out-address.ts`).
 */
import { describe, expect, it } from "vitest";

import {
  priceAnchorOf,
  priceCentsOf,
  readProductAddress,
  readProductPage,
} from "../src/product-page.ts";
import { readableProductAddress } from "../src/signed-out-address.ts";

/** Parse a page body. */
function pageOf(bodyHtml: string): Document {
  return new DOMParser().parseFromString(
    `<!doctype html><html><body>${bodyHtml}</body></html>`,
    "text/html",
  );
}

const AMAZON_PAGE = `
  <span id="productTitle">Example Headphones</span>
  <div id="corePriceDisplay_desktop_feature_div"><span class="a-price priceToPay"><span class="a-offscreen">$43.99</span><span aria-hidden="true">$43<sup>99</sup></span></span></div>`;

describe("product pages", () => {
  it("reads an Amazon product's id, title and price", () => {
    expect(
      readProductPage(pageOf(AMAZON_PAGE), "https://www.amazon.com/Example/dp/B0EXAMPLE1?th=1"),
    ).toEqual({
      shop: "amazon",
      productId: "B0EXAMPLE1",
      title: "Example Headphones",
      priceCents: 4399,
      address: "https://www.amazon.com/Example/dp/B0EXAMPLE1",
    });
  });

  it("reads Walmart's price from its structured data when the markup has none", () => {
    const page = pageOf(`
      <h1 id="main-title">Example Kettle</h1>
      <script type="application/ld+json">{"@type":"Product","name":"Example Kettle","offers":{"price":"24.88"}}</script>`);
    expect(
      readProductPage(page, "https://www.walmart.com/ip/Example-Kettle/123456789")?.priceCents,
    ).toBe(2488);
  });

  it("reads a robot check or a sign-in page as nothing", () => {
    expect(
      readProductPage(
        pageOf("<h4>Enter the characters you see below</h4>"),
        "https://www.amazon.com/dp/B0EXAMPLE1",
      ),
    ).toBeNull();
  });

  it("puts the line after the shown price, not its offscreen copy", () => {
    expect(priceAnchorOf(pageOf(AMAZON_PAGE), "amazon")?.className).toBe("a-price priceToPay");
  });

  it("reads prices as cents", () => {
    expect(priceCentsOf("Now $1,234.5")).toBe(123450);
    expect(priceCentsOf("free")).toBeNull();
  });

  it("reads only https product addresses of its three shops", () => {
    expect(readProductAddress("https://www.target.com/p/example/-/A-12345678")?.productId).toBe(
      "12345678",
    );
    expect(readProductAddress("http://www.amazon.com/dp/B0EXAMPLE1")).toBeNull();
    expect(readProductAddress("https://www.amazon.co.uk/dp/B0EXAMPLE1")).toBeNull();
    expect(readProductAddress("not an address")).toBeNull();
  });
});

describe("the signed-out load", () => {
  const tab = "https://www.amazon.com/Example/dp/B0EXAMPLE1?ref=x";

  it("loads the asking tab's own product, without its query", () => {
    expect(readableProductAddress("https://www.amazon.com/Example/dp/B0EXAMPLE1", tab)).toBe(
      "https://www.amazon.com/Example/dp/B0EXAMPLE1",
    );
  });

  it("refuses another product, another shop or no tab", () => {
    expect(readableProductAddress("https://www.amazon.com/dp/B0OTHER0001", tab)).toBeNull();
    expect(readableProductAddress("https://www.walmart.com/ip/1234567", tab)).toBeNull();
    expect(readableProductAddress("https://www.amazon.com/dp/B0EXAMPLE1", undefined)).toBeNull();
    expect(
      readableProductAddress(
        "https://www.amazon.com/dp/B0EXAMPLE1",
        "https://evil.test/dp/B0EXAMPLE1",
      ),
    ).toBeNull();
  });
});
