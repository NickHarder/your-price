# Your Price: instructions for coding agents

Read `README.md` first. Before a commit: `npm run typecheck && npm run lint && npm test`, and
`npm run e2e` when anything under `src/` or the manifest changes.

- Strict TypeScript, Biome, `.ts` suffixes on relative imports. Names say what the thing is; a doc
  comment on every module, function and exported constant.
- Test first under `tests/` with vitest. Never weaken a test to make it pass.
- `src/disclosure.ts`, `src/automated-pricing.ts`, `src/money.ts`, `src/frames.ts`,
  `src/comparison.ts`, `src/line-view.ts` and `src/sites.ts` are pure: no `chrome`, no DOM, no
  network.
- The page is hostile: build DOM with `createElement` and `textContent`, never HTML strings; draw
  only in Your Price's own shadow roots (`src/own-lines.ts`), and act only on trusted clicks;
  light colours only on the page, since shops stay white.
- Every page that has nothing to say pays for the script too: a scan walks the text once and
  measures only the few candidates, and redraws are capped, so a page can't start a tug of war.
- The only network request is the signed-out load in `src/background.ts`: no cookies, the asking
  tab's own product address only (`src/signed-out-address.ts`), and only while Chrome has granted
  the optional shop permission. No analytics, no server, no remote code.
- Never say "you're paying more" or "overcharged": state both prices and link to why prices differ.
- Wording follows the family's brand guide: "your browser", one-line popup instructions, no
  exclamation marks, no "AI", "powerful", "seamless" or "simply" in the extension's own words.
- Conventional Commits. Work on a branch and open a pull request; never push to `main`.
