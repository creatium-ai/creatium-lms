import {
  MOST_WEBSITE_LOGOS,
  MOST_WEBSITE_PHOTOS,
  type WebsiteLogo,
  type WebsitePhoto,
  type WebsitePictures,
} from '@open-lms/contracts';
import { cleanSvgFile } from './clean-svg.js';
import { measured, type Measured } from './picture-size.js';

export const SVG = 'image/svg+xml';

/** What a website sent. */
export interface Fetched {
  logos: readonly (
    { svg: string } | { type: string; bytes: Uint8Array; icon?: boolean } | undefined
  )[];
  photos: readonly Uint8Array[];
}

/** For all photos of one answer. */
const TOTAL_BYTES = 4 * 1024 * 1024;
/** A photo that fills a card or a screen: wide, large enough, and no strip or banner of words. */
const LEAST_WIDTH = 900;
const LEAST_RATIO = 1.2;
const MOST_RATIO = 2.6;
/** A small file can hold a picture that fills the memory of whoever opens it. */
const MOST_PIXELS = 40_000_000;
/** Fewer bytes for each pixel than this is one plain color with a logo on it. */
const LEAST_DETAIL = 0.015;
const LEAST_LOGO = 48;

/** The same bytes: what comes from another process is no `Buffer` anymore. */
const bufferOf = (bytes: Uint8Array): Buffer =>
  Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);

const drawing = (svg: string | undefined): WebsiteLogo | undefined =>
  svg === undefined ? undefined : { contentType: SVG, data: Buffer.from(svg).toString('base64') };

function fits({ width, height }: Measured, forIcon: boolean): boolean {
  return (
    width * height <= MOST_PIXELS &&
    (forIcon ? width === height && width >= 32 : width >= LEAST_LOGO)
  );
}

function logoOf(logo: Fetched['logos'][number], forIcon = false): WebsiteLogo | undefined {
  if (!logo || 'svg' in logo) {
    return drawing(logo?.svg);
  }
  const bytes = bufferOf(logo.bytes);
  if (logo.type === SVG) {
    return drawing(cleanSvgFile(bytes.toString('utf8'), forIcon));
  }
  const size = measured(bytes);
  return size && fits(size, forIcon)
    ? { contentType: size.contentType, data: bytes.toString('base64') }
    : undefined;
}

function isPhoto({ width, height, isGraphic }: Measured, bytes: number): boolean {
  const ratio = width / height;
  const pixels = width * height;
  const isWide = width >= LEAST_WIDTH && ratio >= LEAST_RATIO && ratio <= MOST_RATIO;
  return !isGraphic && isWide && pixels <= MOST_PIXELS && bytes / pixels >= LEAST_DETAIL;
}

function photoOf(given: Uint8Array): WebsitePhoto | undefined {
  const bytes = bufferOf(given);
  const size = measured(bytes);
  if (!size || !isPhoto(size, bytes.length)) {
    return undefined;
  }
  const { contentType, width, height } = size;
  return { contentType, width, height, data: bytes.toString('base64') };
}

function iconOf(logos: Fetched['logos']): WebsiteLogo | undefined {
  for (const logo of logos) {
    if (logo && 'icon' in logo && logo.icon) {
      const icon = logoOf(logo, true);
      if (icon) {
        return icon;
      }
    }
  }
  return undefined;
}

/** The logos and photos that will do, from what a website sent. No picture is opened here. */
export function pickPictures({ logos, photos }: Fetched): WebsitePictures {
  const kept: WebsitePhoto[] = [];
  let left = TOTAL_BYTES;
  for (const photo of photos.map(photoOf)) {
    const isNew = photo && !kept.some(({ data }) => data === photo.data);
    if (isNew && kept.length < MOST_WEBSITE_PHOTOS && photo.data.length <= left) {
      kept.push(photo);
      left -= photo.data.length;
    }
  }
  const useful = logos
    .map((logo) => logoOf(logo))
    .filter((logo) => logo !== undefined)
    // A page often has its logo twice, for wide and for narrow screens.
    .filter(({ data }, at, all) => all.findIndex((other) => other.data === data) === at);
  const icon = iconOf(logos);
  return { ...(icon && { icon }), logos: useful.slice(0, MOST_WEBSITE_LOGOS), photos: kept };
}
