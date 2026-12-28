import { escapeHtml, webUrl } from './escape.js';

/** The logo of a company and the size of its picture, where that could be read. */
export interface MailLogo {
  /** An http(s) image. */
  url: string;
  width?: number;
  height?: number;
}

const HEIGHT = 32;
/** Fits beside the margins of the narrowest phones. */
const LARGEST_WIDTH = 280;
// The image at the URL can change after delivery, so CSS goes by its current proportions.
const RESPONSIVE_STYLE = `width:auto;height:auto;max-width:100%;max-height:${HEIGHT}px`;

/** Outlook can use dimensions from the image available when the message was sent. */
function attributesOf({ width, height }: MailLogo): string {
  if (!width || !height) {
    return `height="${HEIGHT}"`;
  }
  const scale = Math.min(HEIGHT / height, LARGEST_WIDTH / width);
  const [w, h] = [width, height].map((side) => Math.max(1, Math.round(side * scale)));
  return `width="${w}" height="${h}"`;
}

/** `title` is what it says where images are off. */
export function logoHtml(title: string, logo: MailLogo | undefined): string[] {
  const url = webUrl(logo?.url);
  if (!logo || !url) {
    return [];
  }
  const attributes = attributesOf(logo);
  return [
    `<img src="${escapeHtml(url)}" alt="${escapeHtml(title)}" ${attributes} style="display:block;${RESPONSIVE_STYLE};border:0;margin:0 0 32px">`,
  ];
}
