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

/** Outlook goes by the attributes, others by the style. */
function sizeOf({ width, height }: MailLogo): { attributes: string; style: string } {
  if (!width || !height) {
    return {
      attributes: `height="${HEIGHT}"`,
      style: `width:auto;height:auto;max-width:100%;max-height:${HEIGHT}px`,
    };
  }
  const scale = Math.min(HEIGHT / height, LARGEST_WIDTH / width);
  const [w, h] = [width, height].map((side) => Math.max(1, Math.round(side * scale)));
  return {
    attributes: `width="${w}" height="${h}"`,
    style: `width:${w}px;max-width:100%;height:auto`,
  };
}

/** `title` is what it says where images are off. */
export function logoHtml(title: string, logo: MailLogo | undefined): string[] {
  const url = webUrl(logo?.url);
  if (!logo || !url) {
    return [];
  }
  const { attributes, style } = sizeOf(logo);
  return [
    `<img src="${escapeHtml(url)}" alt="${escapeHtml(title)}" ${attributes} style="display:block;${style};border:0;margin:0 0 32px">`,
  ];
}
