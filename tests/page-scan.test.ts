// @vitest-environment happy-dom
/**
 * Finding a notice on a page (`src/page-scan.ts`): in plain text, small print, a collapsed section
 * or a tooltip; the price it is about; and the pages that only quote the law.
 */
import { afterEach, describe, expect, it } from "vitest";

import { findNotice, lineSpotOf, priceNear, shadowRootsUnder } from "../src/page-scan.ts";

/** Put a page body in the test document and return the body. */
function bodyOf(bodyHtml: string): HTMLElement {
  document.body.innerHTML = bodyHtml;
  return document.body;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("finding a notice on a page", () => {
  it("finds it in small print under a price, and finds that price", () => {
    const body = bodyOf(`
      <div class="product">
        <h1>Example delivery</h1>
        <div class="price-box"><span class="price" style="font-size: 28px">$43.99</span><span style="font-size: 13px">$1.99 delivery</span></div>
        <p style="font-size: 9px">This price was set by an algorithm using your personal data.</p>
      </div>`);
    const found = findNotice(body);
    expect(found?.match.wording).toBe("new-york");
    expect(found?.placement).toBe("small-print");
    expect(found?.price?.textContent).toBe("$43.99");
  });

  it("reads a notice split across formatting as one block", () => {
    const body = bodyOf(
      `<div><span>$12.00</span><p>THIS PRICE WAS SET BY <b>AN ALGORITHM</b> USING <a href="#">YOUR PERSONAL DATA</a></p></div>`,
    );
    const found = findNotice(body);
    expect(found?.element.tagName).toBe("P");
    expect(found?.placement).toBe("near-price");
  });

  it("finds a notice the page hides until a click", () => {
    const body = bodyOf(`
      <div><span>$19.50</span>
        <div style="display: none">This price was set by an algorithm using your personal data</div>
      </div>`);
    expect(findNotice(body)?.placement).toBe("hidden");
  });

  it("finds a notice kept in a tooltip", () => {
    const body = bodyOf(`
      <div><span>$19.50</span>
        <button title="This price was set by an algorithm using your personal data">ⓘ</button>
      </div>`);
    const found = findNotice(body);
    expect(found?.placement).toBe("hidden");
    expect(found?.element.tagName).toBe("BUTTON");
    expect(found?.price?.textContent).toBe("$19.50");
  });

  it("gives no price when none is near, as on a checkout pop-up", () => {
    const body = bodyOf(
      `<div role="dialog"><p>This price was set by an algorithm using your personal data.</p><button>OK</button></div>`,
    );
    const found = findNotice(body);
    expect(found?.placement).toBe("elsewhere");
    expect(found?.price).toBeNull();
  });

  it("ignores an article that quotes the law", () => {
    const body = bodyOf(`
      <article><h1>New York's pricing law</h1><span>Fines run to $1,000.</span>
        <p>Shops must now show “This price was set by an algorithm using your personal data” next to prices.</p>
      </article>`);
    expect(findNotice(body)).toBeNull();
  });

  it("ignores the words inside scripts and its own lines", () => {
    const body = bodyOf(`
      <script>const notice = "This price was set by an algorithm using your personal data";</script>
      <your-price-line>This price was set by an algorithm using your personal data</your-price-line>`);
    expect(findNotice(body)).toBeNull();
  });

  it("reads a notice broken over lines, or split between its last two words", () => {
    expect(
      findNotice(bodyOf("<p>THIS PRICE WAS SET BY AN ALGORITHM<br>USING YOUR PERSONAL<br>DATA</p>"))
        ?.match.wording,
    ).toBe("new-york");
    expect(
      findNotice(
        bodyOf("<p>This price was set by an algorithm using your personal <b>data</b></p>"),
      )?.match.wording,
    ).toBe("new-york");
  });

  it("ignores a notice someone quotes or types", () => {
    const words = "This price was set by an algorithm using your personal data";
    for (const html of [
      `<blockquote><p>${words}</p></blockquote>`,
      `<p><q>${words}</q></p>`,
      `<div contenteditable="true"><p>${words}</p></div>`,
      `<textarea>${words}</textarea>`,
    ]) {
      expect(findNotice(bodyOf(html))?.element.outerHTML, html).toBeUndefined();
    }
  });

  it("ignores the wording on a page that calls itself an article", () => {
    const words = "<p>This price was set by an algorithm using your personal data</p>";
    const body = bodyOf(
      `<script type="application/ld+json">{"@type":"NewsArticle"}</script>${words}`,
    );
    expect(findNotice(body)).toBeNull();
    const meta = document.createElement("meta");
    meta.setAttribute("property", "og:type");
    meta.content = "article";
    document.head.append(meta);
    expect(findNotice(bodyOf(words))).toBeNull();
    meta.remove();
    expect(findNotice(bodyOf(words))).not.toBeNull();
  });

  it("finds nothing on an ordinary page", () => {
    expect(findNotice(bodyOf("<p>Free returns. $5 off your first order.</p>"))).toBeNull();
  });
});

describe("finding the price", () => {
  it("prefers the price drawn largest", () => {
    bodyOf(`
      <section>
        <span style="font-size: 14px">Was $59.99</span>
        <span style="font-size: 30px">$43.99</span>
        <small id="notice">This price was set by an algorithm using your personal data</small>
      </section>`);
    const notice = document.getElementById("notice");
    expect(notice).not.toBeNull();
    expect(priceNear(notice as Element)?.textContent).toBe("$43.99");
  });

  it("takes a sentence with a dollar amount in it for words, not a price", () => {
    bodyOf(
      `<section><p>Orders over $35 ship free to most addresses.</p><small id="notice">x</small></section>`,
    );
    expect(priceNear(document.getElementById("notice") as Element)).toBeNull();
  });

  it("reads a price of a thousand dollars without a comma, and one in parts", () => {
    bodyOf(`<section><b>$1299.00</b><small id="notice">x</small></section>`);
    expect(priceNear(document.getElementById("notice") as Element)?.textContent).toBe("$1299.00");
    bodyOf(
      `<section><div class="p"><span>$</span><span>43</span><span>99</span></div><small id="notice">x</small></section>`,
    );
    expect(priceNear(document.getElementById("notice") as Element)?.className).toBe("p");
  });

  it("passes over a price that is struck out", () => {
    bodyOf(
      `<section><del style="font-size: 30px">$59.99</del><b style="font-size: 20px">$43.99</b><small id="notice">x</small></section>`,
    );
    expect(priceNear(document.getElementById("notice") as Element)?.textContent).toBe("$43.99");
  });
});

describe("the line's spot", () => {
  /** The spot for the element with the id "price". */
  const spotIn = (html: string): string => {
    bodyOf(html);
    const { element, place } = lineSpotOf(document.getElementById("price") as Element);
    return `${place} ${element.id || element.tagName}`;
  };

  it("is under the price's block", () => {
    expect(spotIn(`<div><p id="block"><b id="price">$5</b> each</p></div>`)).toBe("after block");
  });

  it("is under the whole row when the price sits beside its label", () => {
    expect(
      spotIn(
        `<div><div id="row" style="display: flex"><div>Total</div><div id="price">$5</div></div></div>`,
      ),
    ).toBe("after row");
  });

  it("is inside a table cell or list item, never between them", () => {
    expect(
      spotIn(`<table><tbody><tr><td id="cell"><b id="price">$5</b></td></tr></tbody></table>`),
    ).toBe("inside cell");
    expect(spotIn(`<ul><li id="item"><b id="price">$5</b></li></ul>`)).toBe("inside item");
  });

  it("is outside a link or button", () => {
    expect(
      spotIn(`<section><a id="link" href="#"><div><b id="price">$5</b></div></a></section>`),
    ).toBe("after SECTION");
  });
});

describe("a shop built from components", () => {
  /** Give the element with this id a shadow root holding some HTML. */
  const shadowIn = (root: Document | ShadowRoot, id: string, html: string): ShadowRoot => {
    const shadow = (root.getElementById(id) as Element).attachShadow({ mode: "open" });
    shadow.innerHTML = html;
    return shadow;
  };
  const NOTICE = "This price was set by an algorithm using your personal data";

  it("finds a notice in a component, and its price in the component beside it", () => {
    const body = bodyOf(
      `<main><shop-price id="price"></shop-price><shop-note id="note"></shop-note></main>`,
    );
    shadowIn(document, "price", `<div><b id="amount">$43.99</b></div>`);
    const inner = shadowIn(document, "note", `<shop-text id="text"></shop-text>`);
    shadowIn(inner, "text", `<style>p { color: gray }</style><p>${NOTICE}</p>`);
    expect(findNotice(body)).toBeNull();
    const shadows = shadowRootsUnder(body);
    expect(shadows).toHaveLength(3);
    const found = shadows.map(findNotice).find((notice) => notice !== null);
    expect(found?.element.tagName).toBe("P");
    expect(found?.price?.id).toBe("amount");
  });

  it("passes over a component inside a quotation, and Your Price's own", () => {
    const body = bodyOf(
      `<blockquote><shop-note id="note"></shop-note></blockquote><your-price-line id="own"></your-price-line>`,
    );
    shadowIn(document, "note", `<p>${NOTICE}</p>`);
    shadowIn(document, "own", `<p>${NOTICE}</p>`);
    const shadows = shadowRootsUnder(body);
    expect(shadows).toHaveLength(1);
    expect(shadows.map(findNotice)).toEqual([null]);
  });
});

describe("prices in other currencies", () => {
  it("finds the price in euros a European notice is about", () => {
    const body = bodyOf(`<div><p><b>12,99 €</b></p>
      <p>Der Preis wurde auf der Grundlage einer automatisierten Entscheidungsfindung personalisiert.</p></div>`);
    const found = findNotice(body);
    expect(found?.match.wording).toBe("automated");
    expect(found?.price?.textContent).toBe("12,99 €");
  });
});
