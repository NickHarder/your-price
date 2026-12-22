/**
 * Reading a product page: which product it is, its title and its price paid, the same way Same
 * Size reads them, so the family agrees on what "the price" is. It reads the shop's own markup
 * first and the page's structured product data (JSON-LD) second. A page it cannot read gives null,
 * and Your Price says nothing there. The signed-out check reads the signed-out copy of a page with
 * the same function, so a robot check or a sign-in wall reads as null too.
 */
import { isOtherCurrency } from "./money.ts";

/** The shops Your Price reads. */
export type Shop = "amazon" | "walmart";

/** Every shop, in the order the popup and the store listing name them. */
export const SHOPS: readonly Shop[] = ["amazon", "walmart"];

/** What Your Price reads from one product page. */
export interface ProductReading {
  readonly shop: Shop;
  readonly productId: string;
  readonly title: string;
  readonly priceCents: number | null;
  /** Where the price was read: the price shown, or the page's structured data. */
  readonly priceFrom: "page" | "data" | null;
  /** Who sells it at that price, or null when the page doesn't say. */
  readonly seller: string | null;
  /** The page's address without its query or fragment, to link back from the popup. */
  readonly address: string;
}

/** How each shop names its product in the address. */
const PRODUCT_ID_PATTERNS: Readonly<Record<Shop, RegExp>> = {
  amazon: /\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:[/?]|$)/,
  walmart: /\/ip\/(?:[^/]+\/)?(\d{5,})(?:[/?]|$)/,
};

/**
 * Where each shop writes its title and its price paid, the price's places in order: Amazon writes it
 * under the title and again in the buy box, which comes first on some pages, and the line belongs
 * under the title's.
 */
const SHOP_SELECTORS: Readonly<
  Record<Shop, { readonly title: string; readonly prices: readonly string[] }>
> = {
  amazon: {
    title: "#productTitle",
    prices: [
      "#corePriceDisplay_desktop_feature_div .priceToPay .a-offscreen",
      "#corePrice_feature_div .a-price .a-offscreen",
      ".priceToPay .a-offscreen",
    ],
  },
  walmart: {
    title: "h1#main-title, h1[itemprop='name']",
    prices: ["[itemprop='price']"],
  },
};

/** Where Amazon names the seller of the price shown. Walmart's is left unread. */
const SELLER_SELECTOR =
  "#merchantInfoFeature_feature_div .offer-display-feature-text-message, #sellerProfileTriggerId";

/** Return the shop of a host, or null for a host Your Price does not read. */
export function shopOfHost(host: string): Shop | null {
  const bareHost = host.replace(/^www\./, "");
  if (bareHost === "amazon.com") {
    return "amazon";
  }
  if (bareHost === "walmart.com") {
    return "walmart";
  }
  return null;
}

/**
 * Read a price paid as cents from a shop's words: "$4.98", "Now $134.00", "current price $5".
 *
 * @param priceWords - The words around the price.
 * @returns Cents, or null when no US dollar amount is there, or a range of them is.
 */
export function priceCentsOf(priceWords: string): number | null {
  if (/\$\s?[\d.,]+\s*(?:-|–|—|to)\s*\$/.test(priceWords) || isOtherCurrency(priceWords)) {
    return null;
  }
  const priceMatch = /\$\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?/.exec(priceWords);
  if (priceMatch?.[1] === undefined) {
    return null;
  }
  const dollars = Number(priceMatch[1].replaceAll(",", ""));
  const cents = Number((priceMatch[2] ?? "0").padEnd(2, "0"));
  return dollars * 100 + cents;
}

/** The element that holds the price paid, from the first of the shop's places that is there. */
function priceElementOf(page: Document, shop: Shop): Element | null {
  for (const selector of SHOP_SELECTORS[shop].prices) {
    const element = page.querySelector(selector);
    if (element !== null) {
      return element;
    }
  }
  return null;
}

/** Fold an element's words: spaces folded, ends trimmed; "" when it is missing. */
function wordsOf(element: Element | null): string {
  return (element?.textContent ?? "").replace(/\s+/g, " ").trim();
}

/**
 * Read the price an element shows. Amazon writes it whole in an offscreen copy, or leaves that
 * empty and shows the dollars and cents in two parts.
 */
function shownPriceCentsOf(priceElement: Element | null): number | null {
  if (priceElement === null) {
    return null;
  }
  const content = priceElement.getAttribute("content");
  const parts = priceElement.closest(".a-price");
  if (isOtherCurrency(wordsOf(parts ?? priceElement))) {
    return null;
  }
  const dollars = wordsOf(parts?.querySelector(".a-price-whole") ?? null).replace(/\D/g, "");
  const cents = wordsOf(parts?.querySelector(".a-price-fraction") ?? null);
  return (
    (content ? priceCentsOf(`$${content}`) : null) ??
    priceCentsOf(wordsOf(priceElement)) ??
    (dollars === "" ? null : priceCentsOf(`$${dollars}.${cents || "00"}`))
  );
}

/** A product in the page's structured data, the fields Your Price reads. */
interface StructuredProduct {
  readonly name: string | null;
  readonly priceCents: number | null;
}

/** Find the first Product in a JSON-LD value, which may be a list or a graph. */
function findProduct(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findProduct(item);
      if (found !== null) {
        return found;
      }
    }
    return null;
  }
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const node = value as Record<string, unknown>;
  const nodeType = node["@type"];
  const isProduct =
    nodeType === "Product" || (Array.isArray(nodeType) && nodeType.includes("Product"));
  return isProduct ? node : findProduct(node["@graph"]);
}

/** Read the page's structured product data, if it has any. */
function structuredProductOf(page: Document): StructuredProduct | null {
  for (const script of page.querySelectorAll("script[type='application/ld+json']")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(script.textContent ?? "");
    } catch {
      continue;
    }
    const product = findProduct(parsed);
    if (product === null) {
      continue;
    }
    const offers = Array.isArray(product.offers) ? product.offers[0] : product.offers;
    const offerPrice =
      typeof offers === "object" && offers !== null
        ? (offers as Record<string, unknown>).price
        : undefined;
    const priceNumber = typeof offerPrice === "string" ? Number(offerPrice) : offerPrice;
    return {
      name: typeof product.name === "string" ? product.name : null,
      priceCents:
        typeof priceNumber === "number" && Number.isFinite(priceNumber)
          ? Math.round(priceNumber * 100)
          : null,
    };
  }
  return null;
}

/** A product page's address, read: its shop, the shop's id for the product, and where it is. */
export interface ProductAddress {
  readonly shop: Shop;
  readonly productId: string;
  readonly origin: string;
  /** The address without its query or fragment. */
  readonly address: string;
}

/**
 * Read a product page's address.
 *
 * @param pageAddress - Any address.
 * @returns The product it names, or null when it isn't an https product page of a shop Your Price
 *   reads.
 */
export function readProductAddress(pageAddress: string): ProductAddress | null {
  let address: URL;
  try {
    address = new URL(pageAddress);
  } catch {
    return null;
  }
  const shop = address.protocol === "https:" ? shopOfHost(address.hostname) : null;
  if (shop === null) {
    return null;
  }
  const productId = PRODUCT_ID_PATTERNS[shop].exec(address.pathname)?.[1];
  if (productId === undefined) {
    return null;
  }
  return {
    shop,
    productId,
    origin: address.origin,
    address: `${address.origin}${address.pathname}`,
  };
}

/** The parts of a shop's address that pick one seller's offer, which the plain address wouldn't. */
const SELLER_PARAMETERS = ["smid", "m", "selectedSellerId", "selectedOfferId", "sellerId"];

/**
 * Whether an address picks one seller's offer. The signed-out load leaves the query out, so it
 * could show another seller's price, and the two can't be compared.
 *
 * @param pageAddress - A product page's address.
 * @returns True when it names a seller.
 */
export function picksSeller(pageAddress: string): boolean {
  const { searchParams } = new URL(pageAddress);
  return SELLER_PARAMETERS.some((parameter) => searchParams.has(parameter));
}

/**
 * Read a product page.
 *
 * @param page - The page.
 * @param pageAddress - Its address.
 * @returns What it says of its product, or null when it is not a product page Your Price can read.
 */
export function readProductPage(page: Document, pageAddress: string): ProductReading | null {
  const product = readProductAddress(pageAddress);
  if (product === null) {
    return null;
  }
  const { shop, productId } = product;
  const selectors = SHOP_SELECTORS[shop];
  const structured = structuredProductOf(page);
  const title = wordsOf(page.querySelector(selectors.title)) || structured?.name || "";
  if (title === "") {
    return null;
  }
  const shownCents = shownPriceCentsOf(priceElementOf(page, shop));
  const priceCents = shownCents ?? structured?.priceCents ?? null;
  return {
    shop,
    productId,
    title,
    priceCents,
    priceFrom: shownCents !== null ? "page" : priceCents !== null ? "data" : null,
    seller: wordsOf(page.querySelector(SELLER_SELECTOR)) || null,
    address: product.address,
  };
}

/**
 * The element the price line goes after: the price paid, where a shopper is already looking.
 *
 * @param page - The page.
 * @param shop - Its shop.
 * @returns The price's element, or null when the page has none.
 */
export function priceAnchorOf(page: Document, shop: Shop): Element | null {
  const price = priceElementOf(page, shop);
  if (price === null) {
    return null;
  }
  // Amazon's price paid is an offscreen copy inside the shown price: follow the shown one.
  return price.closest(".a-price, .priceToPay") ?? price;
}
