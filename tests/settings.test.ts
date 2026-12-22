/**
 * The switches and the sites turned off (`src/settings.ts`), and the manifest against them.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  CHECK_ORIGINS,
  checkOnFrom,
  noticesOnFrom,
  offSitesAfter,
  offSitesFrom,
} from "../src/settings.ts";

describe("settings", () => {
  it("shows notices unless turned off, and checks only when turned on", () => {
    expect([undefined, true, false].map(noticesOnFrom)).toEqual([true, true, false]);
    expect([undefined, true, false].map(checkOnFrom)).toEqual([false, true, false]);
  });

  it("turns a site off once and on again", () => {
    const off = offSitesAfter(offSitesAfter(["a.test"], "b.test", true), "b.test", true);
    expect(off).toEqual(["a.test", "b.test"]);
    expect(offSitesAfter(off, "a.test", false)).toEqual(["b.test"]);
  });

  it("reads anything else in storage as no sites", () => {
    expect(offSitesFrom("a.test")).toEqual([]);
    expect(offSitesFrom([1, "a.test", null])).toEqual(["a.test"]);
  });

  it("asks for no more than the manifest offers", () => {
    const manifest = JSON.parse(
      readFileSync(join(import.meta.dirname, "..", "src", "manifest.json"), "utf8"),
    );
    expect(manifest.optional_host_permissions).toEqual([...CHECK_ORIGINS]);
    expect(manifest.permissions).toEqual(["storage"]);
    expect(manifest.host_permissions).toBeUndefined();
    expect(manifest.description.length).toBeLessThanOrEqual(132);
  });
});
