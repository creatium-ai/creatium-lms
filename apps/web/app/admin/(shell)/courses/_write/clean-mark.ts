import { ContentUrl, PLAIN_MARKS, WORD_SIZES, type PageMark } from '@open-lms/contracts';
import { colorOf, fontOf } from './word-marks';

interface EditorMark {
  type: string;
  attrs?: Record<string, unknown>;
}

function typographyMark(type: 'font' | 'size', attrs: EditorMark['attrs']): PageMark[] {
  if (type === 'font') {
    const name = fontOf(attrs?.name);
    return name ? [{ type, attrs: { name } }] : [];
  }
  const size = WORD_SIZES.find((one) => one === attrs?.size);
  return size ? [{ type, attrs: { size } }] : [];
}

/** A mark as the API takes it. Nothing for one that it does not know. */
export function markOf({ type, attrs }: EditorMark): PageMark[] {
  if (type === 'link') {
    const href = ContentUrl.safeParse(attrs?.href);
    return href.success ? [{ type, attrs: { href: href.data } }] : [];
  }
  if (type === 'color' || type === 'highlight') {
    const color = colorOf(attrs?.color);
    return color === null ? [] : [{ type, attrs: { color } }];
  }
  if (type === 'size' || type === 'font') {
    return typographyMark(type, attrs);
  }
  return PLAIN_MARKS.filter((plain) => plain === type).map((plain) => ({ type: plain }));
}
