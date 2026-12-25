import { cleanSvg } from './clean-svg.js';
import { attributeOf, elementsOf, isWithin, treeOf, wordsOf, type Element } from './elements.js';

export interface PicturePlaces {
  /** The likeliest logo first: an address, or a clean drawing that is in the page itself. */
  logos: ({ url: string } | { svg: string })[];
  /** Addresses in the order of the page; the photo the page is shared with comes last. */
  photos: string[];
  /** Pages of the same website that say who the company is. */
  about: string[];
}

const MOST_LOGOS = 4;
const MOST_PHOTOS = 24;
/** Of each kind, while a page is read. */
const MOST_KEPT = 60;
/** As wide as a large screen needs. */
const WANTED_WIDTH = 1600;

const NAMED = ['id', 'class', 'alt', 'src', 'aria-label', 'title'];
const saysLogo = (element: Element): boolean =>
  NAMED.some((name) => /logo|brand/i.test(attributeOf(element, name) ?? ''));
const isTop = (element: Element): boolean =>
  element.tagName === 'header' ||
  element.tagName === 'nav' ||
  /(^|[\s_-])(header|navbar|masthead|topbar)/i.test(attributeOf(element, 'class') ?? '');

/** The home link at the top of a page has the logo in it, whatever it is called. */
function isHomeLink(element: Element, base: URL): boolean {
  const href = element.tagName === 'a' ? attributeOf(element, 'href') : undefined;
  const url = href === undefined ? null : URL.parse(href, base);
  return url?.origin === base.origin && /^\/([a-z]{2}(-[a-z]{2})?\/?)?$/i.test(url.pathname);
}

interface Offer {
  url: string;
  width: number;
}

/** `a.jpg 800w, b.jpg 1600w`: a comma inside an address has no space after it. */
const offersOf = (set: string): Offer[] =>
  set
    .split(/,\s+/)
    .map((one) => one.trim().split(/\s+/))
    .filter(([, size]) => /^\d+w$/.test(size ?? ''))
    .map(([url, size]) => ({ url, width: Number.parseInt(size, 10) }));

/** The address of a picture at the smallest size that is still wide enough. */
function addressOf(image: Element): string | undefined {
  const set = attributeOf(image, 'srcset') ?? attributeOf(image, 'data-srcset') ?? '';
  const offers = offersOf(set).sort((one, other) => one.width - other.width);
  const wanted = offers.find(({ width }) => width >= WANTED_WIDTH) ?? offers.at(-1);
  return wanted?.url ?? attributeOf(image, 'data-src') ?? attributeOf(image, 'src');
}

/** Never a photo, whatever is in it. */
const DRAWN = /\.(svg|gif|ico)$/i;
const LEAST_SAID = 500;
/** A picture that says itself that it is small needs no asking. */
const isSmall = (image: Element): boolean =>
  Number.parseInt(attributeOf(image, 'width') ?? '', 10) < LEAST_SAID &&
  attributeOf(image, 'srcset') === undefined;

const ABOUT = /\b(about|company|who-we-are|our-story|careers|team|people|offices?|locations?)\b/i;

function aboutPage(link: Element, base: URL): URL | undefined {
  const url = URL.parse(attributeOf(link, 'href') ?? '', base);
  if (url?.origin !== base.origin || url.pathname === base.pathname || !ABOUT.test(url.pathname)) {
    return undefined;
  }
  url.search = '';
  url.hash = '';
  return url;
}

/** `"logo": "..."` or `"logo": { "url": "..." }`, as a company describes itself to search engines. */
const SAID_LOGO = /"logo"\s*:\s*(?:\{[^{}]{0,500}?"(?:url|contentUrl)"\s*:\s*)?"([^"]{1,500})"/;

/** Reads one page. Each find is kept once. */
class Places {
  readonly logos: PicturePlaces['logos'] = [];
  readonly said: string[] = [];
  readonly icons: string[] = [];
  readonly photos: string[] = [];
  readonly shared: string[] = [];
  readonly about: string[] = [];

  constructor(private readonly base: URL) {}

  private keep(into: string[], address: string | undefined): void {
    const url = address ? URL.parse(address, this.base) : null;
    const isRoom = into.length < MOST_KEPT;
    if (isRoom && url?.protocol === 'https:' && !into.includes(url.href)) {
      into.push(url.href);
    }
  }

  private isLogo(element: Element): boolean {
    const isAtTop = isWithin(element, isTop);
    return isAtTop && isWithin(element, (one) => saysLogo(one) || isHomeLink(one, this.base));
  }

  img(element: Element): void {
    if (this.isLogo(element)) {
      const found: string[] = [];
      this.keep(found, attributeOf(element, 'src') ?? attributeOf(element, 'data-src'));
      this.logos.push(...found.map((url) => ({ url })));
    } else if (!isSmall(element)) {
      this.keep(this.photos, addressOf(element));
    }
  }

  svg(element: Element): void {
    const drawing = this.logos.length < MOST_LOGOS && this.isLogo(element) && cleanSvg(element);
    if (drawing) {
      this.logos.push({ svg: drawing });
    }
  }

  meta(element: Element): void {
    const name = attributeOf(element, 'property') ?? attributeOf(element, 'name');
    if (name === 'og:image' || name === 'twitter:image') {
      this.keep(this.shared, attributeOf(element, 'content'));
    }
  }

  link(element: Element): void {
    if (attributeOf(element, 'rel')?.toLowerCase().startsWith('apple-touch-icon')) {
      this.keep(this.icons, attributeOf(element, 'href'));
    }
  }

  script(element: Element): void {
    if (attributeOf(element, 'type') === 'application/ld+json') {
      const address = SAID_LOGO.exec(wordsOf(element))?.[1].replace(/\\\//g, '/');
      this.keep(this.said, address);
    }
  }

  a(element: Element): void {
    const page = aboutPage(element, this.base);
    this.keep(this.about, page?.href);
  }
}

const READ = ['img', 'svg', 'meta', 'link', 'script', 'a'] as const;
type Read = (typeof READ)[number];
const isRead = (name: string): name is Read => (READ as readonly string[]).includes(name);

/** Where the pictures of a page are. Nothing is asked for yet. */
export function picturePlacesOf({ url, text }: { url: string; text: string }): PicturePlaces {
  const places = new Places(new URL(url));
  for (const element of elementsOf(treeOf(text))) {
    if (isRead(element.tagName)) {
      places[element.tagName](element);
    }
  }
  const { logos, said, icons, photos, shared, about } = places;
  return {
    logos: [...logos, ...[...said, ...icons].map((one) => ({ url: one }))].slice(0, MOST_LOGOS),
    photos: [...photos, ...shared]
      .filter((one) => !DRAWN.test(new URL(one).pathname))
      .slice(0, MOST_PHOTOS),
    about,
  };
}
