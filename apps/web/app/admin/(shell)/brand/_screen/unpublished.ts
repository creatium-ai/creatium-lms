import type { PictureKind } from '../../../../_api/brand';
import { COPY, PICTURE_NAMES } from './copy';

/** What is published on its own: a picture, the colors, or the theme. */
export type PartOf = PictureKind | 'look' | 'theme' | 'font';

/** What each part is called, in the order they have on the page. */
const PART_NAMES: Readonly<Record<PartOf, string>> = {
  theme: COPY.theme,
  logo: COPY.logo,
  icon: COPY.icon,
  look: COPY.color,
  font: 'Font',
  ...PICTURE_NAMES,
};
const ORDER = Object.keys(PART_NAMES) as PartOf[];

/** How many changes wait to be published, and what they are about. */
export function unpublishedWords(parts: readonly PartOf[]): { title: string; names: string } {
  const title =
    parts.length === 1 ? '1 change is not live yet' : `${parts.length} changes are not live yet`;
  const names = ORDER.filter((part) => parts.includes(part)).map((part) => PART_NAMES[part]);
  return { title, names: names.join(', ') };
}

/** The same in one line, for a screen reader. */
export function sentenceOf(parts: readonly PartOf[]): string {
  const { title, names } = unpublishedWords(parts);
  return `${title}: ${names}`;
}
