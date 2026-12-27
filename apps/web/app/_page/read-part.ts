import type { PageInline } from '@open-lms/contracts';

/** Plain text for accessible names and the list of headings. */
export function readPart(part: PageInline): string {
  if (part.type === 'math') {
    return part.attrs.tex;
  }
  return part.type === 'text' ? part.text : ' ';
}
