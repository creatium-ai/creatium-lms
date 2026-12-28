import {
  PICTURE_SIDES,
  ContentUrl,
  EMBED_HEIGHTS,
  MAX_BUTTON_LENGTH,
  MAX_EMBED_TITLE_LENGTH,
  MAX_PICTURE_TEXT_LENGTH,
  type PageBlock,
  type PagePicture,
} from '@open-lms/contracts';
import type { EditorNode } from './clean-doc';

/** Half of a letter, and what a database cannot hold. */
export const UNKEPT = /[\0\p{Cs}]/gu;

export const textOf = (value: unknown, most: number): string =>
  typeof value === 'string' ? value.replace(UNKEPT, '').slice(0, most).replace(UNKEPT, '') : '';

/** The size and the words under it are only kept when they are not what a picture has anyway. */
function pictureOf(attrs: Record<string, unknown>): PagePicture[] {
  const { pictureId, size } = attrs;
  const isSized = size === 'small' || size === 'medium';
  const side = isSized ? PICTURE_SIDES.find((one) => one === attrs.side) : undefined;
  const caption = textOf(attrs.caption, MAX_PICTURE_TEXT_LENGTH);
  return typeof pictureId === 'string'
    ? [
        {
          type: 'image',
          attrs: {
            pictureId,
            alt: textOf(attrs.alt, MAX_PICTURE_TEXT_LENGTH),
            ...(attrs.decorative === true && { decorative: true }),
            ...(isSized && { size }),
            ...(side && { side }),
            ...(caption.trim() ? { caption } : {}),
          },
        },
      ]
    : [];
}

function buttonOf(attrs: Record<string, unknown>): PageBlock[] {
  const label = textOf(attrs.label, MAX_BUTTON_LENGTH);
  const url = ContentUrl.safeParse(attrs.url);
  return label.trim() && url.success ? [{ type: 'button', attrs: { label, url: url.data } }] : [];
}

/** The height is only kept when it is not the one an embed has anyway. */
function embedOf({ url, height, ...attrs }: Record<string, unknown>): PageBlock[] {
  const title = textOf(attrs.title, MAX_EMBED_TITLE_LENGTH);
  const own = EMBED_HEIGHTS.find((name) => name === height && name !== 'medium');
  return typeof url === 'string' && title.trim()
    ? [{ type: 'embed', attrs: { url, title, ...(own ? { height: own } : {}) } }]
    : [];
}

/** A divider, a picture, a video, an embed or a button. One that is not whole is left out. */
export function mediaOf({ type, attrs = {} }: EditorNode): PageBlock[] {
  switch (type) {
    case 'horizontalRule':
    case 'contents':
      return [{ type }];
    case 'image':
      return pictureOf(attrs);
    case 'button':
      return buttonOf(attrs);
    case 'embed':
      return embedOf(attrs);
    case 'package':
      return [{ type }];
    case 'video':
      return typeof attrs.url === 'string' ? [{ type, attrs: { url: attrs.url } }] : [];
    default:
      return [];
  }
}
