/**
 * Make Your Price's promo videos into `store/`, to the family's promo plan: one idea, *See when a
 * price is about you.*, opened on the viewer's own checkout rather than the logo, with the
 * family's brand codes (the icon in the corner from the first frame, the subtract blade that cuts
 * the old thing in two, the shared end card with "An extension by Nick Harder"):
 *
 * - `promo-trailer.mp4`: 40 seconds, 1920x1080, with music (`tools/promo-music.ts`, in C major),
 *   for the listing's YouTube video: a delivery order whose notice that the price was set from the
 *   shopper's data sits in 9-pixel print, lit ("It says so in the small print."); Your Price's
 *   line under the total; the subtract, which cuts the old card in two and brings in the one with
 *   the line ("See when a price is about you."); the signed-out check; where it works; the end card.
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
import { takeShots } from "./promo-shots.ts";
import {
  cornerIconHtml,
  cornerIconShown,
  endCardAnimations,
  endCardHtml,
  type FamilyBrand,
  type Filming,
  familyStageCss,
  film,
  flownIn,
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
import { familyFontFaceCss } from "./store-frames.ts";

/** The repository's root, one folder above this tool, and where the videos go. */
const REPOSITORY_ROOT = join(import.meta.dirname, "..");
const STORE_FOLDER = join(REPOSITORY_ROOT, "store");

/** Where `--stills` asks the stills to go, if it does. */
const STILLS_ARGUMENT_INDEX = process.argv.indexOf("--stills");
const STILLS_FOLDER =
  STILLS_ARGUMENT_INDEX >= 0 ? process.argv[STILLS_ARGUMENT_INDEX + 1] : undefined;

/** Your Price's crimson and rose (`src/icons/icon.svg`), and the family's muted text. */
const MUTED_COLOR = "#666a76";
const ACCENT_COLOR = "#a1122e";
const BRIGHT_ACCENT_COLOR = "#f4a3ae";

/** A PNG or SVG as a data address, for an `<img>`. */
function dataAddressOf(bytes: Buffer, mimeType: string): string {
  return `data:${mimeType};base64,${bytes.toString("base64")}`;
}

/** A PNG's size in CSS pixels: half its size in device pixels, from its header. */
function cssSizeOf(png: Buffer): { width: number; height: number } {
  return { width: png.readUInt32BE(16) / 2, height: png.readUInt32BE(20) / 2 };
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
  closingLine: "Nothing about you leaves your browser.",
};

/** Where Your Price helps, as the sites scene's pills. */
const PLACES = ["Delivery apps", "Rideshare", "Groceries", "Tickets", "Online shops"];

/** The scenes, in order; a cut plays some of them. */
const SCENE_NAMES = ["details", "hold", "swap", "control", "sites", "close"] as const;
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
  totalSeconds: 40,
  upright: false,
  scale: 1.5,
  sceneSeconds: {
    details: [0, 8],
    hold: [8, 14],
    swap: [14, 21],
    control: [21, 27],
    sites: [27, 33],
    close: [33, 40],
  },
};

/** The 15-second cuts: the small print, the swap, the end card. */
const SHORT_SCENES = { details: [0, 5.5], swap: [5.5, 10], close: [10, 15] } as const;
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
const SWAP_MOMENTS = { subtract: 0.6, after: 1.2, sub: 3.2 } as const;

/** How long `flownIn` and `slammedIn` take to land, in seconds (`tools/promo-stage.ts`). */
const FLY_IN_SECONDS = 0.5;
const SLAM_SECONDS = 0.15;

/** The music: C major, its parts on the trailer's cuts; A minor under the small print. */
function musicPlanOf(cut: Cut): MusicPlan {
  const swap = cut.sceneSeconds.swap ?? [0, 0];
  const close = cut.sceneSeconds.close ?? [cut.totalSeconds, cut.totalSeconds];
  const trailerSwap = TRAILER_CUT.sceneSeconds.swap ?? [0, 7];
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
  readonly captionSize: number;
  /** The box the order card is fitted into. */
  readonly card: { top: number; width: number; height: number };
  /** Where the line under the card goes. */
  readonly subTop: number;
}

const WIDE_LAYOUT: Layout = {
  width: stageSize.width,
  height: stageSize.height,
  captionTop: 56,
  captionSize: 56,
  card: { top: 150, width: 900, height: 440 },
  subTop: 612,
};
const UPRIGHT_LAYOUT: Layout = {
  width: uprightStageSize.width,
  height: uprightStageSize.height,
  captionTop: 190,
  captionSize: 50,
  card: { top: 400, width: 660, height: 600 },
  subTop: 1040,
};

/** The order card's place: fitted into the layout's box, centred across. */
function cardPlace(
  layout: Layout,
  png: Buffer,
): { left: number; top: number; width: number; height: number } {
  const size = cssSizeOf(png);
  const scale = Math.min(layout.card.width / size.width, layout.card.height / size.height);
  const width = size.width * scale;
  return {
    left: (layout.width - width) / 2,
    top: layout.card.top,
    width,
    height: size.height * scale,
  };
}

/** The fine print's share of the order card's height, measured from its bottom (`store/demo-shop.html`). */
const FINE_PRINT_FROM_BOTTOM = { top: 0.115, bottom: 0.04 } as const;

/** The order card before and after, with a glow over the fine print of the first. */
function cardsHtml(prefix: string, layout: Layout): string {
  const place = cardPlace(layout, shots.cardBefore);
  const afterPlace = cardPlace(layout, shots.cardAfter);
  const style = (box: typeof place): string =>
    `left:${box.left}px;top:${box.top}px;width:${box.width}px`;
  const glowTop = place.top + place.height * (1 - FINE_PRINT_FROM_BOTTOM.top);
  const glowHeight = place.height * (FINE_PRINT_FROM_BOTTOM.top - FINE_PRINT_FROM_BOTTOM.bottom);
  return `<div class="at" id="${prefix}-card" style="${style(place)};height:${place.height}px">
      <img class="card-img" src="${dataAddressOf(shots.cardBefore, "image/png")}" style="width:100%" alt="">
      <div class="glow ring-${prefix}" style="left:3%;right:3%;top:${glowTop - place.top}px;height:${glowHeight}px"></div>
    </div>
    <img class="at card-img" id="${prefix}-card-after" src="${dataAddressOf(shots.cardAfter, "image/png")}" style="${style(afterPlace)};opacity:0" alt="">`;
}

/** The pictures on the right of the wide stage. */
const SIDE_PICTURE_WIDTH = 700;

/** What Your Price's line says, one line each, beside it in the hold scene. */
const HOLD_LINES = [
  "The shop\u2019s own words.",
  "Right under the price.",
  "And where they hid it.",
];

/** The stage for a layout: every scene, the corner icon. */
function stageHtmlOf(layout: Layout, upright: boolean): string {
  const caption = (id: string, text: string, extraStyle = ""): string =>
    `<div class="at centered caption pop" id="${id}" style="top:${layout.captionTop}px;${extraStyle}">${text}</div>`;
  const place = cardPlace(layout, shots.cardBefore);
  const strokeBox = {
    left: place.left,
    top: place.top + place.height * 0.25,
    width: place.width,
    height: place.height * 0.5,
  };
  const sideImage = (id: string, png: Buffer): string =>
    `<img class="at window pop" id="${id}" src="${dataAddressOf(png, "image/png")}" style="left:${1280 - 60 - SIDE_PICTURE_WIDTH}px;top:${(720 - (cssSizeOf(png).height * SIDE_PICTURE_WIDTH) / cssSizeOf(png).width) / 2 + 20}px;width:${SIDE_PICTURE_WIDTH}px" alt="">`;
  const sideText = `left:70px;top:170px;width:${1280 - 60 - SIDE_PICTURE_WIDTH - 100}px`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
  ${familyFontFaceCss(REPOSITORY_ROOT)}
  ${familyStageCss(layout.width, layout.height)}
  .caption { font-size: ${layout.captionSize}px; font-weight: 800; letter-spacing: -0.025em; line-height: 1.08; padding: 0 40px; }
  .sub { font-size: 27px; font-weight: 500; color: ${MUTED_COLOR}; line-height: 1.35; padding: 0 40px; }
  .window, .card-img { border-radius: 14px; box-shadow: 0 24px 60px rgba(40, 36, 28, .22); }
  .glow { position: absolute; opacity: 0; border-radius: 6px; background: rgba(244, 163, 174, .45); border: 3px solid ${ACCENT_COLOR}; }
  .place { display: inline-block; margin: 10px 12px; padding: 16px 28px; border-radius: 999px; background: #fff; font-size: 36px; font-weight: 700; box-shadow: 0 10px 30px rgba(40, 36, 28, .14); }
</style></head><body>
  ${cornerIconHtml(BRAND)}

  <div class="scene" id="details">
    ${caption("details-question", "Is this your price, or everyone\u2019s?")}
    ${caption("details-count", "It says so in the small print.")}
    ${cardsHtml("details", layout)}
    <div class="at centered sub pop" id="details-sub" style="top:${layout.subTop}px">\u201cThis price was set by an algorithm using your personal data.\u201d</div>
  </div>

  ${
    upright
      ? ""
      : `<div class="scene" id="hold">
    <div class="at" style="${sideText}">
      <div class="caption pop" id="hold-caption" style="padding:0">Your Price brings it to the price.</div>
      ${HOLD_LINES.map((line, lineIndex) => `<div class="sub pop" id="hold-line-${lineIndex}" style="padding:0;margin-top:${lineIndex === 0 ? 40 : 12}px">${line}</div>`).join("")}
    </div>
    ${sideImage("hold-panel", shots.cardAfter)}
  </div>`
  }

  <div class="scene" id="swap">
    ${cardsHtml("swap", layout)}
    ${subtractStrokeHtml("swap-stroke", BRAND, strokeBox)}
    ${caption("swap-caption", "See when a price is about you.")}
    <div class="at centered sub pop" id="swap-sub" style="top:${layout.subTop}px">One line, right where you pay.</div>
  </div>

  ${
    upright
      ? ""
      : `<div class="scene" id="control">
    <div class="at" style="${sideText}">
      <div class="caption pop" id="control-caption" style="padding:0">Check the signed-out price.</div>
      <div class="sub pop" id="control-sub" style="padding:0;margin-top:28px">Amazon, Walmart and Target. Off until you turn it on.</div>
    </div>
    ${sideImage("control-panel", shots.productWithCheck)}
  </div>

  <div class="scene" id="sites">
    ${caption("sites-caption", "Wherever a price is set for you.")}
    <div class="at centered" style="top:220px;padding:0 110px">
      ${PLACES.map((name, placeIndex) => `<span class="place pop" id="place-${placeIndex}">${name}</span>`).join("")}
    </div>
    <div class="at centered sub pop" id="sites-sub" style="top:520px">The sites that say so are listed in your browser, nowhere else.</div>
  </div>`
  }

  ${endCardHtml(BRAND, upright)}

  <div class="at" style="left:0;right:0;bottom:0;height:10px;background:${ACCENT_COLOR};z-index:20"></div>
</body></html>`;
}

/** Every animation of a cut. A scene's moments are seconds from its start in the trailer. */
function animationsOf(cut: Cut): StageAnimation[] {
  const animations: StageAnimation[] = [];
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
      // The question is on screen with the order from the first frame; the small print lights,
      // and the answer replaces the question in the frame the answer lands.
      const glowAt = at(2.2);
      const countAt = at(3.2);
      animations.push(shownUntil("#details-question", startSeconds, countAt));
      animations.push(poppedIn(".ring-details", glowAt, "scale(1.08)"));
      animations.push(slammedIn("#details-count", countAt));
      animations.push(poppedIn("#details-sub", countAt + 0.6 * pace));
    }
    if (sceneName === "hold") {
      animations.push(shownOnCut("#hold-caption", startSeconds));
      animations.push(poppedIn("#hold-panel", at(0.4), "translateY(60px) scale(.94)"));
      HOLD_LINES.forEach((_line, lineIndex) => {
        animations.push(poppedIn(`#hold-line-${lineIndex}`, at(1.6 + lineIndex * 0.9)));
      });
    }
    if (sceneName === "swap") {
      const subtractAt = at(SWAP_MOMENTS.subtract);
      // The small print starts lit, as the first scene left it, and falls away with the card.
      animations.push({ selector: ".ring-swap", keyframes: [{ at: 0, opacity: 1 }] });
      animations.push(...subtractAnimations("swap-stroke", subtractAt, ["#swap-card"]));
      animations.push(flownIn("#swap-card-after", at(SWAP_MOMENTS.after)));
      // The caption slams down in the frame the new card lands.
      const landsAt = at(SWAP_MOMENTS.after) + FLY_IN_SECONDS;
      animations.push(slammedIn("#swap-caption", landsAt - SLAM_SECONDS));
      animations.push(poppedIn("#swap-sub", at(SWAP_MOMENTS.sub)));
    }
    if (sceneName === "control") {
      animations.push(shownOnCut("#control-caption", startSeconds));
      animations.push(poppedIn("#control-panel", at(0.4), "translateY(60px) scale(.94)"));
      animations.push(poppedIn("#control-sub", at(1.8)));
    }
    if (sceneName === "sites") {
      animations.push(shownOnCut("#sites-caption", startSeconds));
      PLACES.forEach((_name, placeIndex) => {
        animations.push(poppedIn(`#place-${placeIndex}`, at(0.6 + placeIndex * 0.35)));
      });
      animations.push(poppedIn("#sites-sub", at(2.8)));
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

/**
 * When each element lands (first reaches full opacity), in frames, and the pairs that land within
 * four frames of each other without landing together: the near misses that read as a mistake on
 * screen, beside the stage's own check of when things start. The blade's cut is left out, since
 * its pieces are meant to follow one another.
 */
function auditLandings(cut: Cut): string[] {
  const framesPerSecond = 30;
  const landings = animationsOf(cut)
    // The end card is the family's (`endCardAnimations`), checked by the stage's own rule.
    .filter((animation) => !/stroke|slice|^#swap-card$|^#end-/.test(animation.selector))
    .flatMap((animation) => {
      const landing = animation.keyframes.find((keyframe) => Number(keyframe.opacity) === 1);
      return landing ? [{ selector: animation.selector, seconds: landing.at }] : [];
    });
  const findings: string[] = [];
  for (const one of landings) {
    for (const other of landings) {
      // Landings within a hundredth of a second are the same frame.
      const gapFrames = (other.seconds - one.seconds) * framesPerSecond;
      if (gapFrames > 0.3 && gapFrames <= 4) {
        findings.push(
          `${cut.fileName}: ${one.selector} at ${one.seconds.toFixed(2)} s, ${other.selector} ${gapFrames.toFixed(1)} frame(s) later`,
        );
      }
    }
  }
  return findings;
}

if (process.argv.includes("--audit")) {
  for (const cut of [TRAILER_CUT, SHORT_CUT, UPRIGHT_CUT]) {
    console.log(auditLandings(cut).join("\n") || `${cut.fileName}: no near misses`);
  }
  process.exit(0);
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
