import {
  canRecord,
  embedAddress,
  isEmbedCode,
  LinkActivity,
  type LibraryKind,
  type LinkOpening,
} from '@open-lms/contracts';
import type { ClipboardEvent } from 'react';
import { ACTIVITY_LABEL, type LinkShown } from '../../../../_api/link-activity';
import { withScheme } from './whole-address';

/** What a form holds of a link that is a lesson, besides its address. */
export interface LinkValues {
  /** `page` for a link without a label. */
  activity: LinkActivity | 'page';
  openIn: LinkOpening;
  skillIds?: string[];
  /** Asked only of a lesson that can. */
  mayRecord: boolean;
}

export const EMPTY_LINK: LinkValues = { activity: 'page', openIn: 'tab', mayRecord: false };

export const LINK_COPY = {
  activity: 'What is it?',
  frame: 'Show inside the course page',
  mayRecord: 'Can use the microphone and camera',
  urlHint: 'An address or an embed code.',
  needsHttps: 'To show it inside the course page, give an address that starts with https://.',
} as const;

export const ACTIVITY_OPTIONS = [
  { value: 'page', label: 'Web page' },
  ...LinkActivity.options.map((value) => ({ value, label: ACTIVITY_LABEL[value] })),
];

export const activityOf = (value: string): LinkValues['activity'] =>
  LinkActivity.safeParse(value).data ?? 'page';

/** Whether it is asked at all: only of a roleplay, coach or simulation inside the course page. */
export const asksToRecord = ({ activity, openIn }: Omit<LinkValues, 'mayRecord'>): boolean =>
  activity !== 'page' && canRecord({ activity, openIn });

/** As it is sent: only what is not so already for a plain web page. */
export const linkShownOf = ({ activity, openIn, mayRecord, skillIds }: LinkValues): LinkShown => ({
  ...(activity === 'assessment' && skillIds?.length ? { skillIds } : {}),
  ...(activity === 'page' ? {} : { activity }),
  ...(openIn === 'tab' ? {} : { openIn }),
  ...(mayRecord && asksToRecord({ activity, openIn }) ? { mayRecord } : {}),
});

export const linkValuesOf = ({ activity, openIn, mayRecord, skillIds }: LinkShown): LinkValues => ({
  ...(skillIds?.length ? { skillIds } : {}),
  activity: activity ?? 'page',
  openIn: openIn ?? 'tab',
  mayRecord: mayRecord ?? false,
});

/** Nothing tells whether a frame shows anything, so only the learner can say it is done. */
export const ruleOf = <Rule extends string>(values: {
  openIn: LinkOpening;
  completionRule: Rule;
}): Rule | 'on_confirm' => (values.openIn === 'frame' ? 'on_confirm' : values.completionRule);

/** Whether it was asked to show inside a page that a browser would not show it in. */
export const isFramedHttp = ({ openIn, url }: LinkValues & { url: string }): boolean =>
  openIn === 'frame' && /^\s*http:/i.test(url);

export type Typed = LinkValues & { kind: LibraryKind; url: string };
type Choice = Pick<Typed, 'kind' | 'activity' | 'openIn'>;

/** The page an embed code gave, and what was chosen before it. */
interface Embed {
  page: string;
  before: Choice;
}

/** What was typed, and what an embed code changed of it. */
export interface Filled<T> {
  values: T;
  embed?: Embed;
}

/** An address up to its query, which an author may still change. */
export const pageOf = (url: string): string => url.trim().split(/[?#]/)[0] ?? '';

const choiceOf = ({ kind, activity, openIn }: Typed): Choice => ({ kind, activity, openIn });

/**
 * An embed code becomes the address it frames, shown inside the course page, and the rest of it is
 * dropped. Pasted where a video or a coach was asked for, that is what the link is.
 */
function withEmbed<T extends Typed>({ values, embed }: Filled<T>): Filled<T> | null {
  const url = isEmbedCode(values.url) ? embedAddress(values.url) : undefined;
  if (url === undefined) {
    return null;
  }
  const before = embed?.before ?? choiceOf(values);
  const activity = values.kind === 'link' ? values.activity : values.kind;
  const next: T = { ...values, url, activity, kind: 'link', openIn: 'frame' };
  return { values: next, embed: { page: pageOf(url), before } };
}

/** A link in place of what was asked for. Once its address is another one, that is back. */
export const linkInstead = <T extends Typed>(
  { values, embed }: Filled<T>,
  link: Pick<LinkValues, 'activity' | 'openIn'>,
): Filled<T> => ({
  values: { ...values, ...link, kind: 'link' },
  embed: { page: pageOf(values.url), before: embed?.before ?? choiceOf(values) },
});

/** A label or a place chosen after the paste is the author's own, and stays. */
const chosen = ({ page, before }: Embed, { activity, openIn }: Partial<Typed>): Embed => ({
  page,
  before: { ...before, ...(activity ? { activity } : {}), ...(openIn ? { openIn } : {}) },
});

/** The site an address is on, or null while it is not one. */
export function siteOf(typed: string): string | null {
  const url = withScheme(typed).trim();
  return URL.canParse(url) ? new URL(url).origin : null;
}

/** The microphone and camera were allowed to one site. Another has to be allowed them again. */
function forSameSite<T extends Typed>(was: T, { values, embed }: Filled<T>): Filled<T> {
  const site = siteOf(was.url);
  const isSame = site === null || site === siteOf(values.url);
  return isSame ? { values, embed } : { values: { ...values, mayRecord: false }, embed };
}

/**
 * The form after a change. Once the address of an embed code is cleared or replaced, what the code
 * chose goes too, and the author's own choice is back. A type chosen after it stays.
 */
export const filledIn = <T extends Typed>(was: Filled<T>, change: Partial<T>): Filled<T> =>
  forSameSite(was.values, withChange(was, change));

function withChange<T extends Typed>(was: Filled<T>, change: Partial<T>): Filled<T> {
  const values = { ...was.values, ...change };
  const embed = was.embed && change.kind === undefined ? chosen(was.embed, change) : undefined;
  if (embed === undefined || pageOf(values.url) === embed.page) {
    return withEmbed({ values, embed }) ?? { values, embed };
  }
  const restored = { values: { ...values, ...embed.before } };
  return withEmbed(restored) ?? restored;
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
