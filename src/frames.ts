/**
 * Which site a frame belongs to. Shops put checkouts, menus and price boxes in frames from other
 * addresses; a notice in one is the site's in the address bar, so that site's switch and its place
 * in the list are the ones that count. Pure.
 */

/** The least room, in pixels, a frame needs to show a person a notice; trackers' frames have none. */
const SMALLEST_FRAME = { width: 160, height: 40 } as const;

/**
 * The host of the site a page is part of.
 *
 * @param ownHost - The page's own host.
 * @param ancestorOrigins - The origins of the pages it is framed in, nearest first; empty for a
 *   page that isn't framed.
 * @returns The outermost page's host, or the page's own when that one can't be told.
 */
export function siteHostOf(ownHost: string, ancestorOrigins: readonly string[]): string {
  const outermost = ancestorOrigins.at(-1);
  if (outermost === undefined || !URL.canParse(outermost)) {
    return ownHost;
  }
  return new URL(outermost).host || ownHost;
}

/**
 * Whether the manifest leaves a site out. Chrome applies its `exclude_matches` to a frame's own
 * address, so a frame inside a mail or social site has to be told apart here.
 *
 * @param siteHost - The outermost page's host.
 * @param excludedMatches - The manifest's patterns, such as "https://*.gov/*".
 * @returns True when a pattern names the host.
 */
export function isLeftOut(siteHost: string, excludedMatches: readonly string[]): boolean {
  return excludedMatches.some((pattern) => {
    const host = /^https:\/\/([^/]+)\//.exec(pattern)?.[1];
    if (host === undefined) {
      return false;
    }
    return host.startsWith("*.")
      ? siteHost === host.slice(2) || siteHost.endsWith(host.slice(1))
      : siteHost === host;
  });
}

/**
 * Whether a frame has room to show a person a notice.
 *
 * @param width - Its width, in pixels.
 * @param height - Its height, in pixels.
 * @returns True when it does.
 */
export function hasRoom(width: number, height: number): boolean {
  return width >= SMALLEST_FRAME.width && height >= SMALLEST_FRAME.height;
}
