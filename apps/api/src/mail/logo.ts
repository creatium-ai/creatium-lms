import { escapeHtml, webUrl } from './escape.js';

/** The logo of a company and the size of its picture. */
export interface MailLogo {
  /** An http(s) image. */
  url: string;
  width: number;
  height: number;
}

const HEIGHT = 32;
/** Fits beside the margins of the narrowest phones. */
const LARGEST_WIDTH = 280;

function drawnAt({ width, height }: MailLogo): { width: number; height: number } {
  const scale = Math.min(HEIGHT / height, LARGEST_WIDTH / width);
  const side = (pixels: number): number => Math.max(1, Math.round(pixels * scale));
  return { width: side(width), height: side(height) };
}

/** `title` is what it says where images are off. Outlook goes by the attributes, others by the style. */
export function logoHtml(title: string, logo: MailLogo | undefined): string[] {
  const url = webUrl(logo?.url);
  if (!logo || !url) {
    return [];
  }
  const { width, height } = drawnAt(logo);
  return [
    `<img src="${escapeHtml(url)}" alt="${escapeHtml(title)}" width="${width}" height="${height}" style="display:block;width:${width}px;max-width:100%;height:auto;border:0;margin:0 0 32px">`,
  ];
}
