// The rule of the real API for a change that says what it was made from.
import type { Course } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';

const FIELDS = ['title', 'description', 'objectives', 'category', 'content'] as const;
type Seen = Partial<Record<(typeof FIELDS)[number] | 'coverVersion', unknown>>;
type Chosen = Partial<Pick<Course, 'thumbnailUrl' | 'coverPhoto'>>;
export interface SeenBefore {
  was?: Seen;
}

type Parts = Record<string, unknown>;

/** An uploaded file by its id, as `was` tells it. Its length is a part of the file. */
const withId = ({ file, ...content }: Parts): Parts =>
  file
    ? { ...content, durationSeconds: null, videoId: (file as { videoId: string }).videoId }
    : content;

/** What a course opens, or another field. The order of the parts says nothing. */
function plain(value: unknown): string {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return JSON.stringify(value || null);
  }
  const parts = Object.entries(withId(value as Parts)).filter(([, part]) => part !== null);
  return JSON.stringify(parts.sort(([one], [other]) => one.localeCompare(other)));
}

/** A change that keeps the uploaded file means the one its author saw. */
function meant(sent: unknown, was: unknown): unknown {
  const { videoId } = (was ?? {}) as Parts;
  const { kind, url } = (sent ?? {}) as Parts;
  return videoId && kind === 'video' && url === undefined ? { ...(sent as Parts), videoId } : sent;
}

const letters = (field: string, value: unknown): unknown =>
  field === 'category' && typeof value === 'string' ? value.toLowerCase() : value;

/** Another picture was chosen, and would delete an uploaded one that was not seen. */
const hidesUnseen = (course: Course, { was, thumbnailUrl, coverPhoto }: SeenBefore & Chosen) =>
  Boolean(thumbnailUrl ?? coverPhoto) &&
  was?.coverVersion !== undefined &&
  course.coverVersion !== null &&
  course.coverVersion !== was.coverVersion;

/** Refuses, by name, the fields that are neither what they were nor what is sent. */
export function changedMeanwhile(course: Course, body: Seen & SeenBefore & Chosen) {
  const { was, ...sent } = body;
  const clashes: string[] = FIELDS.filter(
    (field) =>
      sent[field] !== undefined &&
      was?.[field] !== undefined &&
      ![was[field], meant(sent[field], was[field])]
        .map((value) => plain(letters(field, value)))
        .includes(plain(letters(field, course[field]))),
  );
  if (hidesUnseen(course, body)) {
    clashes.push('coverVersion');
  }
  const refused = clashes.map((path) => ({ path, message: 'changed meanwhile' }));
  return refused.length === 0 ? null : (failure('conflict', refused) satisfies Answer);
}

/**
 * Hands a change on without its `was`, unless a field of it is neither what was seen nor what is
 * sent: then those are named and nothing is saved.
 */
export function unlessMoved<Saved>(
  now: object | undefined,
  body: unknown,
  save: (sent: unknown) => Saved,
): Saved | Answer {
  const { was, ...sent } = (body ?? {}) as Parts & { was?: Parts };
  if (!was || !now) {
    return save(was ? sent : body);
  }
  const clashes = Object.keys(was).filter(
    (field) =>
      sent[field] !== undefined &&
      ![was[field], sent[field]].map(plain).includes(plain((now as Parts)[field])),
  );
  const refused = clashes.map((path) => ({ path, message: 'changed meanwhile' }));
  return refused.length === 0 ? save(sent) : failure('conflict', refused);
}
