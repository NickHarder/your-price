/**
 * Make Your Price's promo videos into `store/`, to the family's promo plan: one story in everyday
 * words, slow enough for someone who has never heard of it, with the family's brand codes (the icon
 * in the corner from the first frame, the subtract blade, the shared end card):
 *
 * - `promo-trailer.mp4`: 30 seconds, 1920x1080, with music (`tools/promo-music.ts`, in C major),
 *   for the listing's YouTube video: an order's total ("Your total is $41.23."); a ring round the
 *   small print under it ("Is that the price for everyone?"); the blade, which cuts the small print
 *   away ("Your Price reads the small print."); Your Price's line in its place ("This price was set
 *   using your data."); the end card.
 * - `promo-video.mp4`: 15 seconds, 1280x720, with music, for X and LinkedIn: the same order in
 *   three lines: "Is this price personal?", "Your Price tells you.", and the line itself.
 * - `promo-short.mp4`: the same 15 seconds upright, 1080x1920, for Shorts, Reels and TikTok.
 *
 * Every page in it is a picture of the real, built extension on made-up pages
 * (`tools/promo-shots.ts`). Run after `npm run build`:
 *
 *     node tools/make-promo-videos.ts [--stills <directory>]
 *
 * --stills saves a still of every beat of every cut and encodes nothing, to check the framing.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { beatSeconds, type MusicPlan, promoMusicWav } from "./promo-music.ts";
import { type OrderFoot, SHOT_SCALE, takeShots } from "./promo-shots.ts";
import {
  cornerIconHtml,
  cornerIconShown,
  easings,
  endCardAnimations,
  endCardHtml,
  type FamilyBrand,
  type Filming,
  familyStageCss,
  film,
  readingSeconds,
  type StageAnimation,
  shownPlainly,
  stageSize,
  stills,
  subtractAnimations,
  subtractStrokeHtml,
  uprightStageSize,
} from "./promo-stage.ts";
import { familyClosingLineWithRequests, familyFontFaceCss } from "./store-frames.ts";

/** The repository's root, one folder above this tool, and where the videos go. */
const REPOSITORY_ROOT = join(import.meta.dirname, "..");
const STORE_FOLDER = join(REPOSITORY_ROOT, "store");

/** Where `--stills` asks the stills to go, if it does. */
const STILLS_ARGUMENT_INDEX = process.argv.indexOf("--stills");
const STILLS_FOLDER =
  STILLS_ARGUMENT_INDEX >= 0 ? process.argv[STILLS_ARGUMENT_INDEX + 1] : undefined;

/** Your Price's crimson and rose (`src/icons/icon.svg`). */
const ACCENT_COLOR = "#a1122e";
const BRIGHT_ACCENT_COLOR = "#f4a3ae";

/** A PNG or SVG as a data address, for an `<img>`. */
function dataAddressOf(bytes: Buffer, mimeType: string): string {
  return `data:${mimeType};base64,${bytes.toString("base64")}`;
}

/** A PNG's size in CSS pixels: from its header, over the shots' scale. */
function cssSizeOf(png: Buffer): { width: number; height: number } {
  return {
    width: png.readUInt32BE(16) / SHOT_SCALE,
    height: png.readUInt32BE(20) / SHOT_SCALE,
  };
}

const BRAND: FamilyBrand = {
  name: "Your Price",
  iconAddress: dataAddressOf(
    readFileSync(join(REPOSITORY_ROOT, "src/icons/icon.svg")),
    "image/svg+xml",
  ),
  deepAccent: ACCENT_COLOR,
  brightAccent: BRIGHT_ACCENT_COLOR,
  tagline: "See when a price is about you.",
  detail: "Tells you when a shop says your price is personal.",
  closingLine: familyClosingLineWithRequests,
};

/** The words in the pictures that a viewer reads, to time the scenes by. */
const TOTAL_WORDS = "Total $41.23";
const BUTTON_WORDS = "Place order";
const LINE_WORDS = "This price was set by an algorithm using your personal data.";

/** A line of the story: its caption, when it comes, and the picture's words that are new in it. */
interface StoryLine {
  readonly caption: string;
  readonly startSeconds: number;
  readonly pictureWords: string;
}

/** A cut of the video: its story, when each thing in its picture moves, its size and its file. */
interface Cut {
  readonly fileName: string;
  readonly totalSeconds: number;
  readonly upright: boolean;
  readonly scale: number;
  readonly foot: OrderFoot;
  /** Whether the line's picture starts with its name, "Your Price", or at its bold sentence. */
  readonly namesLine: boolean;
  readonly story: readonly StoryLine[];
  /** When the order settles, the ring comes, the blade cuts, the line comes, its words are marked. */
  readonly moves: {
    readonly order: number | null;
    readonly ring: number;
    readonly blade: number;
    readonly line: number;
    readonly mark: number;
  };
}

/** How long the end card stays, in seconds. */
const END_CARD_SECONDS = 5;

const shots = await takeShots();

const TRAILER_CUT: Cut = {
  fileName: "promo-trailer.mp4",
  totalSeconds: 30,
  upright: false,
  scale: 1.5,
  foot: shots.orderFoot,
  namesLine: true,
  story: [
    {
      caption: "Your total is $41.23.",
      startSeconds: 0,
      pictureWords: `${TOTAL_WORDS} ${BUTTON_WORDS}`,
    },
    { caption: "Is that the price for everyone?", startSeconds: 4.5, pictureWords: "" },
    { caption: "Your Price reads the small print.", startSeconds: 9.5, pictureWords: "" },
    {
      caption: "This price was set using your data.",
      startSeconds: 15,
      pictureWords: `Your Price ${LINE_WORDS}`,
    },
  ],
  moves: { order: 0.3, ring: 6, blade: 12, line: 16.5, mark: 20.5 },
};

/** The 15-second cuts: the question, the answer and the line. */
const SHORT_STORY = {
  totalSeconds: 15,
  foot: shots.orderFootShort,
  namesLine: false,
  story: [
    { caption: "Is this price personal?", startSeconds: 0, pictureWords: "$41.23" },
    { caption: "Your Price tells you.", startSeconds: 3, pictureWords: LINE_WORDS },
  ],
  moves: { order: null, ring: 0.7, blade: 3.8, line: 4.8, mark: 7.5 },
} as const;
const SHORT_CUT: Cut = {
  ...SHORT_STORY,
  fileName: "promo-video.mp4",
  upright: false,
  scale: 1,
};
const UPRIGHT_CUT: Cut = {
  ...SHORT_STORY,
  fileName: "promo-short.mp4",
  upright: true,
  scale: 1.5,
};

/** Stop when a line of a story leaves before a first-time viewer can have read it. */
function checkReadingTime(cut: Cut): void {
  cut.story.forEach(({ caption, startSeconds, pictureWords }, lineIndex) => {
    const nextStart = cut.story[lineIndex + 1]?.startSeconds ?? cut.totalSeconds - END_CARD_SECONDS;
    const words = `${caption} ${pictureWords}`.trim().split(/\s+/).length;
    if (nextStart - startSeconds < readingSeconds(words)) {
      throw new Error(
        `${cut.fileName}: "${caption}" needs ${readingSeconds(words)} s for its ${words} words`,
      );
    }
  });
}

/** The music: C major under the answer, from the blade on; A minor under the question. */
function musicPlanOf(cut: Cut): MusicPlan {
  return {
    totalSeconds: cut.totalSeconds,
    problemSeconds: 0,
    fixSeconds: Math.ceil((cut.moves.blade + 0.6) / beatSeconds) * beatSeconds,
    closeSeconds: cut.totalSeconds - END_CARD_SECONDS,
    subtractSeconds: cut.moves.blade,
    problemChords: [
      [57, 60, 64],
      [53, 57, 60],
      [55, 59, 62],
      [52, 56, 59],
    ],
    grooveChords: [
      [60, 64, 67],
      [55, 59, 62],
      [57, 60, 64],
      [53, 57, 60],
    ],
    closingChord: [60, 64, 67],
  };
}

/** Where things sit on a stage, wide or upright. */
interface Layout {
  readonly width: number;
  readonly height: number;
  readonly captionTop: number;
  /** The order's card: its top and width. */
  readonly card: { readonly top: number; readonly width: number };
}

const WIDE_LAYOUT: Layout = {
  ...stageSize,
  captionTop: 52,
  card: { top: 164, width: 720 },
};
const UPRIGHT_LAYOUT: Layout = {
  ...uprightStageSize,
  captionTop: 210,
  card: { top: 430, width: 640 },
};

/** The room round the small print inside its ring, in the shot's CSS pixels. */
const RING_MARGIN = 9;

/** The stage of a cut: the order's card in its three pieces, the captions and the end card. */
function stageHtmlOf(cut: Cut, layout: Layout): string {
  const { foot } = cut;
  const drawn = layout.card.width / cssSizeOf(foot.total).width;
  const totalHeight = cssSizeOf(foot.total).height * drawn;
  const restHeight = cssSizeOf(foot.rest).height * drawn;
  const lineCut = cut.namesLine ? 0 : (shots.line.sentenceTop - RING_MARGIN) * drawn;
  const lineHeight = cssSizeOf(shots.line.picture).height * drawn - lineCut;
  const picture = (bytes: Buffer, top = 0): string =>
    `<img src="${dataAddressOf(bytes, "image/png")}" alt="" style="position:absolute;left:0;top:${top}px;width:100%">`;
  const ring = foot.smallPrint;
  const marks = shots.line.yourData
    .map(
      ({ x, y, width, height }) =>
        `<div class="mark" style="left:${(x - 2) * drawn}px;top:${y * drawn - lineCut}px;width:${(width + 4) * drawn}px;height:${height * drawn}px"></div>`,
    )
    .join("");
  const captions = cut.story
    .map(
      ({ caption }, lineIndex) =>
        `<div class="at centered caption" id="caption-${lineIndex}" style="top:${layout.captionTop}px;opacity:0">${caption}</div>`,
    )
    .join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
  ${familyFontFaceCss(REPOSITORY_ROOT)}
  ${familyStageCss(layout.width, layout.height)}
  .piece { position: absolute; left: 0; width: 100%; }
  .paper { position: absolute; inset: 0; overflow: hidden; background: #fff; }
  .foot { border-radius: 0 0 22px 22px; }
  #card { filter: drop-shadow(0 16px 26px rgba(40, 36, 28, .2)); }
  .ring { position: absolute; border: 6px solid ${ACCENT_COLOR}; border-radius: 24px; opacity: 0; }
  .mark { position: absolute; background: ${BRIGHT_ACCENT_COLOR}; mix-blend-mode: multiply; opacity: 0; border-radius: 6px; }
</style></head><body>
  ${cornerIconHtml(BRAND)}
  <div class="scene" id="order">
    ${captions}
    <div class="at" id="card" style="left:${(layout.width - layout.card.width) / 2}px;top:${layout.card.top}px;width:${layout.card.width}px">
      <div class="piece" id="line" style="top:${totalHeight - 1}px;height:${lineHeight + LINE_FOOT}px;opacity:0">
        <div class="paper foot">${picture(shots.line.picture, -lineCut)}${marks}</div>
      </div>
      <div class="piece" id="rest" style="top:${totalHeight - 1}px;height:${restHeight}px">
        <div class="paper foot">${picture(foot.rest)}<div class="ring" id="ring" style="left:${(ring.x - RING_MARGIN) * drawn}px;top:${(ring.y - RING_MARGIN) * drawn}px;width:${(ring.width + RING_MARGIN * 2) * drawn}px;height:${(ring.height + RING_MARGIN * 2) * drawn}px"></div></div>
      </div>
      <div class="piece" style="top:0;height:${totalHeight}px;"><div class="paper" style="border-radius:22px 22px 0 0">${picture(foot.total)}</div></div>
      ${subtractStrokeHtml("blade", BRAND, { left: 0, top: totalHeight, width: layout.card.width, height: restHeight })}
    </div>
  </div>
  ${endCardHtml(BRAND, cut.upright)}
  <div class="at" style="left:0;right:0;bottom:0;height:10px;background:${ACCENT_COLOR};z-index:20"></div>
</body></html>`;
}

/** The white room under the line's sentence in the card, in stage pixels. */
const LINE_FOOT = 34;

/** Every animation of a cut: one thing at a time, each at rest before the next. */
function animationsOf(cut: Cut): StageAnimation[] {
  const { moves, totalSeconds } = cut;
  const closeStart = totalSeconds - END_CARD_SECONDS;
  const captions = cut.story.map(({ startSeconds }, lineIndex) =>
    shownPlainly(
      `#caption-${lineIndex}`,
      startSeconds,
      cut.story[lineIndex + 1]?.startSeconds ?? totalSeconds,
      totalSeconds,
    ),
  );
  return [
    cornerIconShown(closeStart),
    shownPlainly("#order", 0, closeStart, totalSeconds),
    shownPlainly("#close", closeStart, totalSeconds, totalSeconds),
    ...captions,
    ...(moves.order === null
      ? []
      : [
          {
            selector: "#card",
            keyframes: [
              { at: moves.order, transform: "translateY(20px)", easing: easings.settle },
              { at: moves.order + 0.6, transform: "none" },
            ],
          },
        ]),
    {
      selector: "#ring",
      keyframes: [
        { at: moves.ring, opacity: 0, transform: "scale(1.3)", easing: easings.settle },
        { at: moves.ring + 0.5, opacity: 1, transform: "none" },
      ],
    },
    ...subtractAnimations("blade", moves.blade, ["#rest"]),
    {
      selector: "#line",
      keyframes: [
        { at: moves.line, opacity: 0, transform: "translateY(40px)", easing: easings.settle },
        { at: moves.line + 0.5, opacity: 1, transform: "none" },
      ],
    },
    {
      selector: ".mark",
      keyframes: [
        { at: moves.mark, opacity: 0 },
        { at: moves.mark + 0.5, opacity: 0.8 },
      ],
    },
    ...endCardAnimations(closeStart, BRAND.detail !== null),
  ];
}

/** Save a still of every beat of a cut. */
async function saveStills(cut: Cut, filming: Filming, stillsFolder: string): Promise<void> {
  mkdirSync(stillsFolder, { recursive: true });
  const { ring, blade, line, mark } = cut.moves;
  const moments = [0, ring + 1, blade + 0.25, line - 0.1, line + 1, mark + 1, cut.totalSeconds - 1];
  const pictures = await stills(filming, moments);
  pictures.forEach((picture, pictureIndex) => {
    writeFileSync(join(stillsFolder, `${cut.fileName}-${pictureIndex}.png`), picture);
  });
}

for (const cut of [TRAILER_CUT, SHORT_CUT, UPRIGHT_CUT]) {
  checkReadingTime(cut);
  const layout = cut.upright ? UPRIGHT_LAYOUT : WIDE_LAYOUT;
  const filming: Filming = {
    stageHtml: stageHtmlOf(cut, layout),
    animations: animationsOf(cut),
    totalSeconds: cut.totalSeconds,
    framesPerSecond: 30,
    scale: cut.scale,
    outputPath: join(STORE_FOLDER, cut.fileName),
    ...(cut.upright ? { stage: uprightStageSize } : {}),
    ...(STILLS_FOLDER === undefined ? { musicWav: promoMusicWav(musicPlanOf(cut)) } : {}),
  };
  if (STILLS_FOLDER !== undefined) {
    await saveStills(cut, filming, STILLS_FOLDER);
    continue;
  }
  await film(filming);
  console.log(`store/${cut.fileName}`);
}
