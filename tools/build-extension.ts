/**
 * Build the extension into `dist/`, the folder Chrome loads unpacked and the end-to-end test runs:
 * the manifest, the content script, the popup and the service worker each bundled into one classic
 * script (a content script declared in the manifest cannot import), the welcome and privacy pages
 * with their stylesheet, and the icons' PNGs (`tools/make-icons.ts` draws them).
 *
 * Run: `node tools/build-extension.ts` (or `npm run build`).
 *
 * With `YOUR_PRICE_GRANT_SHOPS=1`, the end-to-end test's build: the shops the signed-out check
 * loads are granted in the manifest, since a test browser can't answer Chrome's permission prompt,
 * and Your Price's shadow roots are open, since the test can't read a closed one.
 * Never ship that build.
 */
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { rolldown } from "rolldown";

/** The repository's root, one folder above this tool. */
const REPOSITORY_ROOT = join(import.meta.dirname, "..");

/** Where the extension's source is. */
const SOURCE_FOLDER = join(REPOSITORY_ROOT, "src");

/** Where the built extension goes; it is rebuilt whole each time. */
const BUILT_EXTENSION_FOLDER = join(REPOSITORY_ROOT, "dist");

/** Bundle one entry of `src/` into one classic script in `dist/`. */
async function bundleScript(entryFileName: string, builtFileName: string): Promise<void> {
  const bundle = await rolldown({ input: join(SOURCE_FOLDER, entryFileName) });
  try {
    await bundle.write({
      file: join(BUILT_EXTENSION_FOLDER, builtFileName),
      format: "iife",
      comments: false,
    });
  } finally {
    await bundle.close();
  }
}

/** The content script with Your Price's shadow roots open, for a test or a screenshot to read. */
function withOpenShadows(script: string): string {
  const opened = script.replace('mode: "closed"', 'mode: "open"');
  if (opened === script) {
    throw new Error("the content script has no closed shadow root to open");
  }
  return opened;
}

/** Write `dist/` from `src/`. */
async function main(): Promise<void> {
  rmSync(BUILT_EXTENSION_FOLDER, { recursive: true, force: true });
  mkdirSync(BUILT_EXTENSION_FOLDER, { recursive: true });
  for (const copiedFileName of [
    "manifest.json",
    "popup.html",
    "welcome.html",
    "privacy.html",
    "page-style.css",
  ]) {
    copyFileSync(join(SOURCE_FOLDER, copiedFileName), join(BUILT_EXTENSION_FOLDER, copiedFileName));
  }
  if (process.env.YOUR_PRICE_GRANT_SHOPS === "1") {
    const manifestPath = join(BUILT_EXTENSION_FOLDER, "manifest.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
    manifest.host_permissions = manifest.optional_host_permissions;
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  }
  await bundleScript("content-script.ts", "content-script.js");
  if (process.env.YOUR_PRICE_GRANT_SHOPS === "1") {
    const scriptPath = join(BUILT_EXTENSION_FOLDER, "content-script.js");
    writeFileSync(scriptPath, withOpenShadows(readFileSync(scriptPath, "utf8")));
  }
  await bundleScript("popup.ts", "popup.js");
  await bundleScript("background.ts", "background.js");
  cpSync(join(SOURCE_FOLDER, "icons"), join(BUILT_EXTENSION_FOLDER, "icons"), {
    recursive: true,
    filter: (sourcePath) => !sourcePath.endsWith(".svg"),
  });
  console.log(`built the extension in ${BUILT_EXTENSION_FOLDER}`);
}

await main();
