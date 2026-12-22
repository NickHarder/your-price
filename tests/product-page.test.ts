// @vitest-environment happy-dom
/**
 * Reading product pages (`src/product-page.ts`) and the one address the service worker will load
 * signed out (`src/signed-out-address.ts`).
 */
import { describe, expect, it } from "vitest";

import {
  picksSeller,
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
      priceFrom: "page",
      seller: null,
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

  it("takes Amazon's price under the title before the buy box's, whichever comes first", () => {
    const page = pageOf(`
      <div id="corePrice_feature_div"><span class="a-price" id="box"><span class="a-offscreen">$19.00</span></span></div>
      ${AMAZON_PAGE}`);
    expect(readProductPage(page, "https://www.amazon.com/dp/B0EXAMPLE1")?.priceCents).toBe(4399);
    expect(priceAnchorOf(page, "amazon")?.className).toBe("a-price priceToPay");
  });

  it("reads who sells it on Amazon", () => {
    const page = pageOf(
      `${AMAZON_PAGE}<div id="merchantInfoFeature_feature_div"><span class="offer-display-feature-text-message"> Woot </span></div>`,
    );
    expect(readProductPage(page, "https://www.amazon.com/dp/B0EXAMPLE1")?.seller).toBe("Woot");
  });

  it("never reads another currency's amount as dollars", () => {
    const page = pageOf(`<span id="productTitle">Example</span>
      <div id="corePriceDisplay_desktop_feature_div"><span class="a-price priceToPay"><span class="a-offscreen"> </span><span aria-hidden="true"><span class="a-price-symbol">CAD </span><span class="a-price-whole">30.</span><span class="a-price-fraction">00</span></span></span></div>`);
    expect(readProductPage(page, "https://www.amazon.com/dp/B0EXAMPLE1")?.priceCents).toBeNull();
    expect(priceCentsOf("C$30.00")).toBeNull();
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

  it("reads Amazon's price from its two parts when the offscreen copy is empty", () => {
    const page = pageOf(`<span id="productTitle">Example Headphones</span>
      <div id="corePriceDisplay_desktop_feature_div"><span class="a-price priceToPay"><span class="a-offscreen"> </span><span aria-hidden="true"><span class="a-price-symbol">$</span><span class="a-price-whole">1,043<span class="a-price-decimal">.</span></span><span class="a-price-fraction">99</span></span></span></div>`);
    expect(readProductPage(page, "https://www.amazon.com/dp/B0EXAMPLE1")?.priceCents).toBe(104399);
  });

  it("says when a price came from structured data, not from what a visitor is shown", () => {
    const page = pageOf(
      `<h1 id="main-title">Kettle</h1><script type="application/ld+json">{"@type":"Product","name":"Kettle","offers":{"price":24.88}}</script>`,
    );
    expect(readProductPage(page, "https://www.walmart.com/ip/Kettle/123456789")?.priceFrom).toBe(
      "data",
    );
  });

  it("reads a range of prices as no price", () => {
    expect(priceCentsOf("$12.99 - $15.99")).toBeNull();
    expect(priceCentsOf("$5 to $9")).toBeNull();
  });

  it("knows an address that picks one seller", () => {
    expect(picksSeller("https://www.amazon.com/dp/B0EXAMPLE1?smid=A1B2")).toBe(true);
    expect(picksSeller("https://www.walmart.com/ip/1234567?selectedSellerId=99")).toBe(true);
    expect(picksSeller("https://www.amazon.com/dp/B0EXAMPLE1?th=1&psc=1")).toBe(false);
  });

  it("reads prices as cents", () => {
    expect(priceCentsOf("Now $1,234.5")).toBe(123450);
    expect(priceCentsOf("$1299.00")).toBe(129900);
    expect(priceCentsOf("free")).toBeNull();
  });

  it("reads only https product addresses of its two shops", () => {
    expect(readProductAddress("https://www.walmart.com/ip/Kettle/123456789")?.productId).toBe(
      "123456789",
    );
    expect(readProductAddress("https://www.target.com/p/example/-/A-12345678")).toBeNull();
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
