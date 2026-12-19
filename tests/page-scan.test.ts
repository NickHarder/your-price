// @vitest-environment happy-dom
/**
 * Finding a notice on a page (`src/page-scan.ts`): in plain text, small print, a collapsed section
 * or a tooltip; the price it is about; and the pages that only quote the law.
 */
import { afterEach, describe, expect, it } from "vitest";

import { findNotice, priceNear } from "../src/page-scan.ts";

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
});
