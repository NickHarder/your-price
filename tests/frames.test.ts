/** Which site a frame is part of, and which frames are left alone (`src/frames.ts`). */
import { describe, expect, it } from "vitest";

import { hasRoom, isLeftOut, siteHostOf } from "../src/frames.ts";

describe("frames", () => {
  it("belong to the outermost page's site", () => {
    expect(siteHostOf("shop.example", [])).toBe("shop.example");
    expect(siteHostOf("pay.example", ["https://frame.example", "https://shop.example"])).toBe(
      "shop.example",
    );
    expect(siteHostOf("pay.example", ["null"])).toBe("pay.example");
  });

  it("are left out in the sites the manifest leaves out", () => {
    const patterns = [
      "https://*.gov/*",
      "https://mail.google.com/*",
      "https://www.google.com/search*",
    ];
    expect(isLeftOut("www.ny.gov", patterns)).toBe(true);
    expect(isLeftOut("mail.google.com", patterns)).toBe(true);
    expect(isLeftOut("shop.example", patterns)).toBe(false);
    expect(isLeftOut("notgov", patterns)).toBe(false);
  });

  it("need room to show a notice", () => {
    expect(hasRoom(0, 0)).toBe(false);
    expect(hasRoom(1, 1)).toBe(false);
    expect(hasRoom(320, 90)).toBe(true);
  });
});
