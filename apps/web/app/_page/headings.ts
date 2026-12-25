import type { PageDoc } from '@open-lms/contracts';

export interface HeadingHere {
  id: string;
  text: string;
  level: number;
}

/** Where a heading is, by its place in the page. */
export const headingId = (at: number): string => `page-part-${at}`;

/** Every heading of a page that says something. */
export const headingsOf = ({ content }: PageDoc): HeadingHere[] =>
  content.flatMap((block, at) => {
    if (block.type !== 'heading') {
      return [];
    }
    const words = (block.content ?? []).map((part) => (part.type === 'text' ? part.text : ' '));
    const text = words.join('').trim();
    return text ? [{ id: headingId(at), text, level: block.attrs.level }] : [];
  });
