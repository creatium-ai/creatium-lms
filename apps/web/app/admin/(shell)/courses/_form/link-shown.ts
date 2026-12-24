import {
  embedAddress,
  isEmbedCode,
  LinkActivity,
  type LibraryKind,
  type LinkOpening,
} from '@open-lms/contracts';
import type { ClipboardEvent } from 'react';
import { ACTIVITY_LABEL, type LinkShown } from '../../../../_api/link-activity';

/** What a form holds of a link that is a lesson, besides its address. */
export interface LinkValues {
  /** `page` for a link without a label. */
  activity: LinkActivity | 'page';
  openIn: LinkOpening;
}

export const EMPTY_LINK: LinkValues = { activity: 'page', openIn: 'tab' };

export const LINK_COPY = {
  activity: 'What is it?',
  frame: 'Show inside the course page',
  urlHint: 'An address or an embed code.',
  needsHttps: 'To show it inside the course page, give an address that starts with https://.',
} as const;

export const ACTIVITY_OPTIONS = [
  { value: 'page', label: 'Web page' },
  ...LinkActivity.options.map((value) => ({ value, label: ACTIVITY_LABEL[value] })),
];

export const activityOf = (value: string): LinkValues['activity'] =>
  LinkActivity.safeParse(value).data ?? 'page';

/** As it is sent: only what is not so already for a plain web page. */
export const linkShownOf = ({ activity, openIn }: LinkValues): LinkShown => ({
  ...(activity === 'page' ? {} : { activity }),
  ...(openIn === 'tab' ? {} : { openIn }),
});

export const linkValuesOf = ({ activity, openIn }: LinkShown): LinkValues => ({
  activity: activity ?? 'page',
  openIn: openIn ?? 'tab',
});

/** Whether it was asked to show inside a page that a browser would not show it in. */
export const isFramedHttp = ({ openIn, url }: LinkValues & { url: string }): boolean =>
  openIn === 'frame' && /^\s*http:/i.test(url);

type Typed = LinkValues & { kind: LibraryKind; url: string };

/**
 * An embed code becomes the address it frames, shown inside the course page, and the rest of it is
 * dropped. Pasted where a video or a coach was asked for, that is what the link is.
 */
export function withEmbed<T extends Typed>(values: T): T {
  const url = isEmbedCode(values.url) ? embedAddress(values.url) : undefined;
  if (url === undefined) {
    return values;
  }
  const activity = values.kind === 'link' ? values.activity : values.kind;
  return { ...values, url, activity, kind: 'link', openIn: 'frame' };
}

/** A field of one line drops the line breaks of a paste, which some embed codes cannot be without. */
export const pasteEmbed =
  (put: (code: string) => void) =>
  (event: ClipboardEvent): void => {
    const text = event.clipboardData.getData('text');
    if (isEmbedCode(text)) {
      event.preventDefault();
      put(text);
    }
  };
