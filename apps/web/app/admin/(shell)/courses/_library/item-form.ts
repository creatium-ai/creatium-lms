import { AddLibraryItemBody, Title } from '@open-lms/contracts';
import { isTooLongAddress } from '../_form/course-form';
import { FIELD_ERRORS } from '../_form/form-copy';
import { lengthOf } from '../_form/length';
import {
  EMPTY_LINK,
  isFramedHttp,
  LINK_COPY,
  linkShownOf,
  type LinkValues,
} from '../_form/link-shown';
import { ITEM_ERRORS, SERVER_URL_ERROR, type FormKind, type ItemField } from './copy';

/** What the form holds, as typed. Numbers stay text until the form is sent. */
export interface ItemValues extends LinkValues {
  kind: FormKind;
  url: string;
  /** Only a file has one, once it is uploaded. */
  fileId: string;
  /** Only a coach or a roleplay has one. */
  targetId: string;
  minutes: string;
  seconds: string;
  title: string;
  description: string;
}

export type ItemErrors = Partial<Record<ItemField, string>>;
export type ItemCheck = { ok: true; body: AddLibraryItemBody } | { ok: false; errors: ItemErrors };

export const EMPTY_ITEM: ItemValues = {
  kind: 'link',
  url: '',
  fileId: '',
  targetId: '',
  minutes: '',
  seconds: '',
  title: '',
  description: '',
  ...EMPTY_LINK,
};

export const isLaunched = (kind: FormKind): boolean => kind === 'coach' || kind === 'roleplay';

function contentOf(values: ItemValues): unknown {
  const { kind } = values;
  const url = values.url.trim();
  if (isLaunched(kind)) {
    return { kind, url, targetId: values.targetId.trim() };
  }
  if (kind === 'file') {
    return { kind, fileId: values.fileId };
  }
  if (kind === 'link') {
    return { kind, url, ...linkShownOf(values) };
  }
  const length = lengthOf(values.minutes, values.seconds);
  return { kind, url, durationSeconds: length.ok ? length.seconds : Number.NaN };
}

// Zod names the place an issue is in; the form names its fields.
function fieldOf([top, inner]: readonly PropertyKey[]): ItemField {
  if (top === 'title' || top === 'description') {
    return top;
  }
  if (inner === 'targetId') {
    return inner;
  }
  return inner === 'durationSeconds' ? 'length' : 'url';
}

const wordsFor = (field: ItemField, kind: FormKind): string =>
  field === 'url' && isLaunched(kind) ? SERVER_URL_ERROR : ITEM_ERRORS[field];

const errorsAt = (paths: readonly (readonly PropertyKey[])[], kind: FormKind): ItemErrors =>
  Object.fromEntries(paths.map(fieldOf).map((field) => [field, wordsFor(field, kind)]));

// The API's own shape, but for a name nobody can see: only the API knows whether it was there before.
const Body = AddLibraryItemBody.extend({ title: Title });

/** The form as the API's body, checked by the API's own shape. */
export function checkItem(values: ItemValues): ItemCheck {
  const parsed = Body.safeParse({
    title: values.title,
    description: values.description.trim() || null,
    content: contentOf(values),
  });
  if (parsed.success) {
    return { ok: true, body: parsed.data };
  }
  const paths = parsed.error.issues.map((issue) => issue.path);
  const errors = errorsAt(paths, values.kind);
  if (parsed.error.issues.some(isTooLongAddress)) {
    errors.url = FIELD_ERRORS.urlTooLong;
  }
  const isFramed = values.kind === 'link' && isFramedHttp(values);
  return { ok: false, errors: { ...errors, ...(isFramed ? { url: LINK_COPY.needsHttps } : {}) } };
}

/** The API refused fields by path, as `body.content.url`: the same errors, on the form's fields. */
export const errorsOfPaths = (paths: readonly string[], kind: FormKind): ItemErrors =>
  errorsAt(
    paths.map((path) => path.split('.').slice(1)),
    kind,
  );
