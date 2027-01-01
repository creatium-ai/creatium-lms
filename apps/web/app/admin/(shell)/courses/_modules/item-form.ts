import {
  canBeSeen,
  cutText,
  MAX_ITEM_DESCRIPTION_LENGTH,
  MAX_TITLE_LENGTH,
  type CreateCourseBody,
} from '@open-lms/contracts';
import {
  checkForm,
  EMPTY_FORM,
  valuesOf,
  type FieldErrors,
  type FormCheck,
  type FormRules,
  type FormValues,
} from '../_form/course-form';
import type { ShownContent } from '../../../../_api/course-shape';
import {
  EMPTY_LINK,
  isFramedHttp,
  LINK_COPY,
  linkShownOf,
  linkValuesOf,
  ruleOf,
  type LinkValues,
} from '../_form/link-shown';
import { pageError } from '../_form/video-page';
import { isUploadedVideo, itemOf, oneLine, type DraftItem } from './draft';
import { ITEM_ERRORS } from './editor-copy';
import { checkOpening, openingError, openingValues, type OpeningValues } from './opening';

/** `opens`: what is wrong with when it opens, which only a lesson of a course has. */
export type ItemErrors = FieldErrors & { opens?: string };
export type ItemCheck = { ok: true; item: DraftItem } | { ok: false; errors: ItemErrors };

/** What the form holds about an item. */
export type ItemValues = FormValues &
  LinkValues & {
    optional?: boolean;
    opens: OpeningValues;
  };

export const EMPTY_ITEM: ItemValues = {
  ...EMPTY_FORM,
  ...EMPTY_LINK,
  opens: openingValues(null),
};

/** An address as people know it: without its scheme. */
export const addressName = (url: string): string =>
  url
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/$/, '');

export const itemValues = (item: DraftItem | null): ItemValues => ({
  ...(item ? valuesOf(item) : EMPTY_FORM),
  ...(item?.optional && { optional: true }),
  opens: openingValues(item?.opens),
  ...(item?.content.kind === 'link' ? linkValuesOf(item.content) : EMPTY_LINK),
});

/** Whether the form can change what the item opens. A package or a file changes by an upload. */
export const hasAddress = ({ content }: DraftItem): boolean =>
  content.kind === 'link' || (content.kind === 'video' && content.url !== null);

/**
 * Whether it plays an uploaded video, of which the form asks how much is to be watched. One just
 * picked from the library is copied as it is there, so it is asked once that is saved.
 */
export const hasFile = ({ content, libraryItemId }: DraftItem): boolean =>
  isUploadedVideo(content) && libraryItemId === undefined;

/** Its title, or its address where none is given and it has one. */
function titleOf({ title, url }: FormValues, hasNone: boolean): string {
  const typed = oneLine(title);
  if (typed || hasNone) {
    return typed;
  }
  // Without an address there is no title either, and only the address is to be asked for.
  return cutText(addressName(url), MAX_TITLE_LENGTH) || '-';
}

const isFixed = (was: DraftItem | null): boolean => was !== null && !hasAddress(was);

/** One from before may stay as it is, as in the API. */
export const isUnseen = (title: string, was: DraftItem | null): boolean =>
  !canBeSeen(title) && title !== was?.title;

/** What is wrong with it, said about an item instead of a course. */
function errorsOf(checked: FormCheck, values: ItemValues, was: DraftItem | null): FieldErrors {
  const found = checked.ok ? {} : checked.errors;
  const description = oneLine(values.description);
  return {
    ...found,
    ...(found.title || isUnseen(titleOf(values, isFixed(was)), was)
      ? { title: ITEM_ERRORS.title }
      : {}),
    ...(values.kind === 'link' && isFramedHttp(values) ? { url: LINK_COPY.needsHttps } : {}),
    ...(description.length > MAX_ITEM_DESCRIPTION_LENGTH
      ? { description: ITEM_ERRORS.description }
      : {}),
    ...pageError(values, was?.content, was?.started),
  };
}

/** What the form asks for: a page or a video. Nothing where that is not part of it. */
function typedIn(
  { content }: CreateCourseBody,
  values: ItemValues,
  was: DraftItem | null,
): ShownContent | undefined {
  if (content?.kind === 'video') {
    if (was && isUploadedVideo(was.content)) {
      return { ...was.content, completionPercent: content.completionPercent };
    }
    return { ...content, url: content.url ?? null, file: null };
  }
  return content?.kind === 'link'
    ? { ...content, ...linkShownOf(values), completionRule: ruleOf(values) }
    : undefined;
}

/** Of an uploaded video only the share to watch is asked, and of a package or a page nothing. */
function rulesOf(was: DraftItem | null): FormRules {
  const keepsFile = was !== null && hasFile(was);
  return { keepsFile, contentFixed: was !== null && !hasAddress(was) && !keepsFile };
}

/** An item as typed: a new one, or what an item becomes. */
export function checkItem(values: ItemValues, was: DraftItem | null, key: string): ItemCheck {
  const description = oneLine(values.description);
  const title = titleOf(values, isFixed(was));
  const { activity: _activity, openIn: _openIn, ...about } = values;
  const { mayRecord: _mayRecord, opens: _opens, ...form } = about;
  const course = { ...form, title, description: '', objectives: '', category: '' };
  const checked = checkForm(course, rulesOf(was));
  const opening = checkOpening(values.opens, was?.opens);
  const errors = { ...errorsOf(checked, values, was), ...openingError(opening) };
  const content = checked.ok ? (typedIn(checked.body, values, was) ?? was?.content) : null;
  if (!content || !opening.ok || Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  const words = { title, description: description || null, content };
  const typed = { optional: values.optional, opens: opening.opens, ...words };
  return { ok: true, item: itemOf(was, typed, key) };
}
