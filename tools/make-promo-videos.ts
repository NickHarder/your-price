/**
 * Make Your Price's promo videos into `store/`, to the family's promo plan: one idea, *See when a
 * price is about you.*, opened on the viewer's own checkout rather than the logo, with the
 * family's brand codes (the icon in the corner from the first frame, the subtract blade that cuts
 * the old thing in two, the shared end card with "An extension by Nick Harder"):
 *
 * - `promo-trailer.mp4`: 30 seconds, 1920x1080, with music (`tools/promo-music.ts`, in C major),
 *   for the listing's YouTube video: a delivery order's total ("Is this your price, or
 *   everyone's?"), then the camera goes down into its 9-pixel print until the notice fills the
 *   frame ("It says so in the small print."); the subtract, which cuts the old total in two and
 *   brings in the one with Your Price's line ("See when a price is about you."), whose button is pressed and leads to the shop's own words;
 *   the signed-out check; where it works; the end card.
 * - `promo-video.mp4`: 15 seconds, 1280x720, with music, for X and LinkedIn: the small print, the
 *   subtract, the end card.
 * - `promo-short.mp4`: the same 15 seconds upright, 1080x1920, for Shorts, Reels and TikTok.
 *
 * Every page in it is a picture of the real, built extension on made-up pages
 * (`tools/promo-shots.ts`). Run after `npm run build`:
 *
 *     node tools/make-promo-videos.ts [--stills <directory>]
 *
 * --stills saves two stills of every scene of every cut and encodes nothing, to check the framing.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { beatSeconds, type MusicPlan, promoMusicWav } from "./promo-music.ts";
import { type Box, SHOT_SCALE, takeShots } from "./promo-shots.ts";
import {
  cameraMovedIn,
  cornerIconHtml,
  cornerIconShown,
  easings,
  endCardAnimations,
  endCardHtml,
  type FamilyBrand,
  type Filming,
  familyStageCss,
  film,
  flownIn,
  pointerPath,
  pointerPresses,
  pointerSvg,
  poppedIn,
  type StageAnimation,
  sceneShown,
  shownOnCut,
  slammedIn,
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
  detail: "On any site that says so.",
  closingLine: familyClosingLineWithRequests,
};

/** Where Your Price helps, as the sites scene's pills. */
const PLACES = ["Food delivery", "Groceries", "Rides", "Tickets", "Online shops"];

/** The scenes, in order; a cut plays some of them. */
const SCENE_NAMES = ["details", "swap", "control", "sites", "close"] as const;
type SceneName = (typeof SCENE_NAMES)[number];

/** A cut of the video: when each scene starts and ends, its stage, its size and its file. */
interface Cut {
  readonly fileName: string;
  readonly totalSeconds: number;
  readonly upright: boolean;
  readonly scale: number;
  /** Each scene's start and end, in seconds; a scene a cut leaves out is absent. */
  readonly sceneSeconds: Partial<Record<SceneName, readonly [number, number]>>;
}

/** The trailer: the plan's beat sheet. */
const TRAILER_CUT: Cut = {
  fileName: "promo-trailer.mp4",
  totalSeconds: 30,
  upright: false,
  scale: 1.5,
  sceneSeconds: {
    details: [0, 5],
    swap: [5, 13],
    control: [13, 19],
    sites: [19, 25],
    close: [25, 30],
  },
};

/** The 15-second cuts: the small print, the swap, the end card. */
const SHORT_SCENES = { details: [0, 4], swap: [4, 10], close: [10, 15] } as const;
const SHORT_CUT: Cut = {
  fileName: "promo-video.mp4",
  totalSeconds: 15,
  upright: false,
  scale: 1,
  sceneSeconds: SHORT_SCENES,
};
const UPRIGHT_CUT: Cut = {
  fileName: "promo-short.mp4",
  totalSeconds: 15,
  upright: true,
  scale: 1.5,
  sceneSeconds: SHORT_SCENES,
};

/** The swap scene's moments, in seconds from its start in the trailer. */
const SWAP_MOMENTS = {
  subtract: 0.6,
  after: 1.2,
  sub: 2.8,
  pointer: 3.6,
  press: 4.7,
  jump: 4.9,
  landed: 5.7,
} as const;

/** How long `flownIn` and `slammedIn` take to land, in seconds (`tools/promo-stage.ts`). */
const FLY_IN_SECONDS = 0.5;
const SLAM_SECONDS = 0.15;

/** The music: C major, its parts on the trailer's cuts; A minor under the small print. */
function musicPlanOf(cut: Cut): MusicPlan {
  const swap = cut.sceneSeconds.swap ?? [0, 0];
  const close = cut.sceneSeconds.close ?? [cut.totalSeconds, cut.totalSeconds];
  const trailerSwap = TRAILER_CUT.sceneSeconds.swap ?? [0, 8];
  const pace = (swap[1] - swap[0]) / (trailerSwap[1] - trailerSwap[0]);
  const subtractAt = swap[0] + SWAP_MOMENTS.subtract * pace;
  return {
    totalSeconds: cut.totalSeconds,
    problemSeconds: 0,
    fixSeconds: Math.ceil((subtractAt + 0.6) / beatSeconds) * beatSeconds,
    closeSeconds: close[0],
    subtractSeconds: subtractAt,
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

const shots = await takeShots();

/** Where things sit on a stage, wide or upright. */
interface Layout {
  readonly width: number;
  readonly height: number;
  readonly captionTop: number;
  /** The window the order is seen through in the first scene, and how close the camera gets. */
  readonly order: { top: number; width: number; height: number; startScale: number };
  /** The total's picture in the swap: its top and width. */
  readonly total: { top: number; width: number };
  /** Where the line under the picture goes. */
  readonly subTop: number;
}

const WIDE_LAYOUT: Layout = {
  width: stageSize.width,
  height: stageSize.height,
  captionTop: 56,
  order: { top: 170, width: 1000, height: 480, startScale: 2.6 },
  total: { top: 150, width: 680 },
  subTop: 638,
};
const UPRIGHT_LAYOUT: Layout = {
  width: uprightStageSize.width,
  height: uprightStageSize.height,
  captionTop: 190,
  order: { top: 400, width: 660, height: 560, startScale: 2.1 },
  total: { top: 430, width: 620 },
  subTop: 880,
};

/** The room left beside the small print when it fills the frame, in stage pixels. */
const SMALL_PRINT_MARGIN = 28;

/** The transform that puts a box of the order in the middle of its window, at a scale. */
function cameraOn(box: Box, scale: number, view: Layout["order"]): string {
  const left = view.width / 2 - (box.x + box.width / 2) * scale;
  const top = view.height / 2 - (box.y + box.height / 2) * scale;
  return `translate(${left}px, ${top}px) scale(${scale})`;
}

/** The scale at which the small print is as wide as its window. */
function smallPrintScale(view: Layout["order"]): number {
  return (view.width - SMALL_PRINT_MARGIN * 2) / shots.orderSmallPrint.width;
}

/** The order through its window, with the notice's lines ready to be marked in the small print. */
function orderHtml(layout: Layout): string {
  const { top, width, height } = layout.order;
  const size = cssSizeOf(shots.order);
  const marks = shots.orderNotice
    .map(
      (line) =>
        `<div class="mark pop" style="left:${line.x - 1}px;top:${line.y}px;width:${line.width + 2}px;height:${line.height}px"></div>`,
    )
    .join("");
  return `<div class="at window" style="left:${(layout.width - width) / 2}px;top:${top}px;width:${width}px;height:${height}px;background:#fff;overflow:hidden">
    <div id="order-camera" style="position:absolute;left:0;top:0;width:${size.width}px;height:${size.height}px;transform-origin:0 0">
      <img src="${dataAddressOf(shots.order, "image/png")}" style="width:100%;display:block" alt="">${marks}
    </div></div>`;
}

/** The total's picture, centred. */
function totalHtml(id: string, picture: Buffer, layout: Layout): string {
  const { top, width } = layout.total;
  return `<img class="at window" id="${id}" src="${dataAddressOf(picture, "image/png")}" alt=""
    style="left:${(layout.width - width) / 2}px;top:${top}px;width:${width}px">`;
}

/** The total with Your Price's line, in a window that can go on down to the small print. */
function totalAfterHtml(layout: Layout): string {
  const { top, width } = layout.total;
  const size = cssSizeOf(shots.totalAfter);
  const picture = (id: string, bytes: Buffer): string =>
    `<img id="${id}" src="${dataAddressOf(bytes, "image/png")}" alt="" style="position:absolute;left:0;top:0;width:100%">`;
  return `<div class="at window" id="swap-after" style="left:${(layout.width - width) / 2}px;top:${top}px;width:${width}px;height:${(size.height * width) / size.width}px;overflow:hidden;opacity:0">
    <div id="swap-page" style="position:absolute;inset:0;transform-origin:0 0">
      ${picture("swap-print", shots.toPrint)}${picture("swap-print-shown", shots.toPrintShown)}
    </div></div>
    <div class="at" id="swap-pointer" style="left:0;top:0;opacity:0"><div id="swap-pointer-press" style="transform-origin:0 0">${pointerSvg}</div></div>`;
}

/** Where the pointer's tip presses "Show the shop's notice", in stage pixels. */
function showButtonPoint(layout: Layout): { x: number; y: number } {
  const { top, width } = layout.total;
  const scale = width / cssSizeOf(shots.toPrint).width;
  const { x, y, width: buttonWidth, height } = shots.showButton;
  return {
    x: (layout.width - width) / 2 + (x + buttonWidth * 0.6) * scale,
    y: top + (y + height * 0.6) * scale,
  };
}

/** The transform that brings the end of the page, with its small print, into the window. */
function pageAtItsEnd(layout: Layout): string {
  const { width } = layout.total;
  const page = cssSizeOf(shots.toPrint);
  const view = cssSizeOf(shots.totalAfter);
  const drawn = width / page.width;
  const left = -(width * (JUMP_SCALE - 1)) / 2;
  const top = (view.height - page.height * JUMP_SCALE) * drawn;
  return `translate(${left}px, ${top}px) scale(${JUMP_SCALE})`;
}

/** How much closer the camera is on the small print once the page has jumped to it. */
const JUMP_SCALE = 1.1;

/** The picture beside the caption in the wide-only scene. */
const SIDE_PICTURE_WIDTH = 640;
const SIDE_PICTURE_LEFT = 1280 - 60 - SIDE_PICTURE_WIDTH;

/** The stage for a layout: every scene, the corner icon. */
function stageHtmlOf(layout: Layout, upright: boolean): string {
  const caption = (id: string, text: string): string =>
    `<div class="at centered caption pop" id="${id}" style="top:${layout.captionTop}px">${text}</div>`;
  const totalSize = cssSizeOf(shots.totalBefore);
  const strokeBox = {
    left: (layout.width - layout.total.width) / 2,
    top: layout.total.top,
    width: layout.total.width,
    height: (totalSize.height * layout.total.width) / totalSize.width,
  };
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
  ${familyFontFaceCss(REPOSITORY_ROOT)}
  ${familyStageCss(layout.width, layout.height)}
  .mark { position: absolute; box-sizing: border-box; background: #fcedef; border-bottom: 1px solid ${ACCENT_COLOR}; mix-blend-mode: multiply; }
</style></head><body>
  ${cornerIconHtml(BRAND)}

  <div class="scene" id="details">
    ${caption("details-question", "Is this your price, or everyone\u2019s?")}
    ${caption("details-answer", "It says so in the small print.")}
    ${orderHtml(layout)}
  </div>

  <div class="scene" id="swap">
    ${totalHtml("swap-before", shots.totalBefore, layout)}
    ${totalAfterHtml(layout)}
    ${subtractStrokeHtml("swap-stroke", BRAND, strokeBox)}
    ${caption("swap-caption", "See when a price is about you.")}
    <div class="at centered sub pop" id="swap-sub" style="top:${layout.subTop}px"><span id="swap-sub-line">The shop\u2019s own notice, right under the price.</span></div>
    <div class="at centered sub" id="swap-jump" style="top:${layout.subTop}px;opacity:0">One press takes you to the shop\u2019s own words.</div>
  </div>

  ${
    upright
      ? ""
      : `<div class="scene" id="control">
    <div class="at" style="left:70px;top:170px;width:${SIDE_PICTURE_LEFT - 110}px">
      <div class="caption pop" id="control-caption" style="padding:0">Check the <span style="white-space:nowrap">signed-out</span> price.</div>
      <div class="sub pop" id="control-sub" style="padding:0;margin-top:28px">On Amazon and Walmart. Off until you turn it on.</div>
    </div>
    <div class="at window pop" id="control-panel" style="left:${SIDE_PICTURE_LEFT}px;top:52px;width:${SIDE_PICTURE_WIDTH}px;overflow:hidden"><img id="control-picture" src="${dataAddressOf(shots.productWithCheck, "image/png")}" style="display:block;width:100%" alt=""></div>
  </div>

  <div class="scene" id="sites">
    ${caption("sites-caption", "Wherever a site says so.")}
    <div class="at centered" style="top:210px;padding:0 110px">
      ${PLACES.map((name, placeIndex) => `<span class="place pop" id="place-${placeIndex}">${name}</span>`).join("")}
    </div>
    <div class="at centered sub pop" id="sites-sub" style="top:520px">Turn it off on any site with one press.</div>
  </div>`
  }

  ${endCardHtml(BRAND, upright)}

  <div class="at" style="left:0;right:0;bottom:0;height:10px;background:${ACCENT_COLOR};z-index:20"></div>
</body></html>`;
}

/** Every animation of a cut. A scene's moments are seconds from its start in the trailer. */
function animationsOf(cut: Cut): StageAnimation[] {
  const animations: StageAnimation[] = [];
  const layout = cut.upright ? UPRIGHT_LAYOUT : WIDE_LAYOUT;
  const closeStart = cut.sceneSeconds.close?.[0] ?? cut.totalSeconds;
  animations.push(cornerIconShown(closeStart));
  for (const sceneName of SCENE_NAMES) {
    const sceneTimes = cut.sceneSeconds[sceneName];
    if (sceneTimes === undefined) continue;
    const [startSeconds, endSeconds] = sceneTimes;
    const trailerTimes = TRAILER_CUT.sceneSeconds[sceneName] ?? sceneTimes;
    // A shorter cut plays a scene's moments closer together, in the same proportions.
    const pace = (endSeconds - startSeconds) / (trailerTimes[1] - trailerTimes[0]);
    const at = (trailerOffsetSeconds: number): number => startSeconds + trailerOffsetSeconds * pace;
    animations.push(sceneShown(`#${sceneName}`, startSeconds, endSeconds, cut.totalSeconds));
    if (sceneName === "details") {
      // The total and the question are there from the first frame. The camera pulls in on the
      // total, then goes down into the small print, and the answer lands as its words fill the
      // frame.
      const { startScale } = layout.order;
      const answerAt = at(2.8);
      const onTotal = (scale: number): string => cameraOn(shots.orderTotal, scale, layout.order);
      animations.push(shownUntil("#details-question", startSeconds, answerAt));
      animations.push({
        selector: "#order-camera",
        keyframes: [
          { at: startSeconds, transform: onTotal(startScale), easing: "ease-out" },
          { at: at(1.4), transform: onTotal(startScale * 1.12), easing: easings.glide },
          {
            at: at(2.7),
            transform: cameraOn(shots.orderSmallPrint, smallPrintScale(layout.order), layout.order),
          },
        ],
      });
      animations.push(slammedIn("#details-answer", answerAt));
      animations.push(poppedIn(".mark", answerAt + 0.4 * pace, "scale(1)"));
    }
    if (sceneName === "swap") {
      animations.push(
        ...subtractAnimations("swap-stroke", at(SWAP_MOMENTS.subtract), ["#swap-before"]),
      );
      animations.push(flownIn("#swap-after", at(SWAP_MOMENTS.after)));
      // The caption slams down in the frame the new total lands.
      const landsAt = at(SWAP_MOMENTS.after) + FLY_IN_SECONDS;
      animations.push(slammedIn("#swap-caption", landsAt - SLAM_SECONDS));
      animations.push(poppedIn("#swap-sub", at(SWAP_MOMENTS.sub)));
      // Then its button is pressed, and the page goes down to the notice it found.
      const point = showButtonPoint(layout);
      const pressAt = at(SWAP_MOMENTS.press);
      const jumpAt = at(SWAP_MOMENTS.jump);
      const landedAt = at(SWAP_MOMENTS.landed);
      animations.push(
        pointerPath("#swap-pointer", [
          { at: at(SWAP_MOMENTS.pointer), x: point.x + 190, y: point.y + 150, shown: false },
          { at: at(SWAP_MOMENTS.pointer) + 0.2, x: point.x + 170, y: point.y + 130, shown: true },
          { at: pressAt - 0.15, ...point, shown: true },
          { at: jumpAt, ...point, shown: true },
          { at: jumpAt + 0.2, ...point, shown: false },
        ]),
        pointerPresses("#swap-pointer-press", [pressAt]),
        {
          selector: "#swap-page",
          keyframes: [
            { at: jumpAt, transform: "translate(0px, 0px) scale(1)", easing: easings.glide },
            { at: landedAt, transform: pageAtItsEnd(layout) },
          ],
        },
        shownOnCut("#swap-print-shown", pressAt),
        shownOnCut("#swap-jump", landedAt),
        shownUntil("#swap-sub-line", startSeconds, landedAt),
      );
    }
    if (sceneName === "control") {
      animations.push(shownOnCut("#control-caption", startSeconds));
      animations.push(poppedIn("#control-panel", at(0.4), "translateY(60px) scale(.94)"));
      animations.push(poppedIn("#control-sub", at(1.8)));
      animations.push(cameraMovedIn("#control-picture", at(2.4), at(4), { x: 30, y: 60 }, 1.05));
    }
    if (sceneName === "sites") {
      animations.push(shownOnCut("#sites-caption", startSeconds));
      PLACES.forEach((_name, placeIndex) => {
        animations.push(poppedIn(`#place-${placeIndex}`, at(0.6 + placeIndex * 0.35)));
      });
      animations.push(poppedIn("#sites-sub", at(3.4)));
    }
    if (sceneName === "close") {
      animations.push(...endCardAnimations(startSeconds, BRAND.detail !== null));
    }
  }
  return animations;
}

/** Shows an element at once from one time and hides it at once at another. */
function shownUntil(selector: string, startSeconds: number, endSeconds: number): StageAnimation {
  return {
    selector,
    keyframes: [
      ...(startSeconds > 0 ? [{ at: startSeconds - 0.001, opacity: 0 }] : []),
      { at: startSeconds, opacity: 1 },
      { at: endSeconds - 0.001, opacity: 1 },
      { at: endSeconds, opacity: 0 },
    ],
  };
}

/** Save two stills of every scene of a cut. */
async function saveStills(cut: Cut, filming: Filming, stillsFolder: string): Promise<void> {
  mkdirSync(stillsFolder, { recursive: true });
  const moments = SCENE_NAMES.flatMap((sceneName) => {
    const sceneTimes = cut.sceneSeconds[sceneName];
    if (sceneTimes === undefined) return [];
    const [startSeconds, endSeconds] = sceneTimes;
    return [
      { name: `${sceneName}-a`, seconds: startSeconds + (endSeconds - startSeconds) * 0.3 },
      { name: `${sceneName}-b`, seconds: endSeconds - 0.3 },
    ];
  });
  const pictures = await stills(
    filming,
    moments.map((moment) => moment.seconds),
  );
  pictures.forEach((picture, pictureIndex) => {
    const moment = moments[pictureIndex];
    if (moment !== undefined) {
      writeFileSync(join(stillsFolder, `${cut.fileName}-${moment.name}.png`), picture);
    }
  });
}

for (const cut of [TRAILER_CUT, SHORT_CUT, UPRIGHT_CUT]) {
  const layout = cut.upright ? UPRIGHT_LAYOUT : WIDE_LAYOUT;
  const filming: Filming = {
    stageHtml: stageHtmlOf(layout, cut.upright),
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
