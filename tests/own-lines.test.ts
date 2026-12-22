// @vitest-environment happy-dom
/** What Your Price draws on a page (`src/own-lines.ts`): out of the page's reach, and one of a kind. */
import { expect, it } from "vitest";

import { buttonOf, drawLine, removeOwn } from "../src/own-lines.ts";

const VIEW = { tone: "loud", headline: "Words", detail: null } as const;

it("draws a line a page's script can't open, press or double", () => {
  document.body.innerHTML = "<p><b>$5</b></p>";
  const price = document.querySelector("b") as Element;
  let presses = 0;
  const button = buttonOf("link", "Turn off here", () => {
    presses += 1;
  });
  const first = drawLine("notice", VIEW, price, [button]);
  expect(first.shadowRoot).toBeNull();
  button.click();
  expect(presses).toBe(0);
  drawLine("notice", VIEW, price, []);
  expect(document.querySelectorAll("your-price-line")).toHaveLength(1);
  removeOwn("notice");
  expect(document.querySelectorAll("your-price-line")).toHaveLength(0);
});
