import { Cmi5Package, ScormPackage } from '@open-lms/contracts';
import { z } from 'zod';
import { CourseModules } from '../../../../_api/course-shape';
import type { PackageKind } from '../../../../_api/package-kind';
import { putFile } from '../_upload/put-file';
import { noAnswer, notStored, refusalOf, type NotStored } from './refusal-of';

const Added = z.union([ScormPackage, Cmi5Package]);
export type AddedPackage = z.infer<typeof Added>;
/** What an upload to a place in a course answers. */
const AddedThere = z.object({
  package: Added,
  itemId: z.string(),
  /** Only for a package with several lessons: the item of each, the first one too. */
  itemIds: z.array(z.string()).optional(),
  course: CourseModules,
});

/** The item that plays the package, and what the course is made of now, others' changes included. */
export type StoredItem = Pick<z.infer<typeof AddedThere>, 'itemId' | 'itemIds' | 'course'>;

/** A module takes a package as a new item. An item takes it in place of the one it has. */
export interface PackagePlace {
  kind: 'module' | 'item';
  id: string;
}

export interface PackageTarget {
  courseId: string;
  /** Left out for a course that is one part. */
  place?: PackagePlace;
  /** The package that was shown there, null for none. Left out when that is not known. */
  seen?: string | null;
  /** The reviewed course revision for a module append. */
  revision?: number;
  wasPublished?: boolean;
}

export type SendEnd = { ok: true; added: AddedPackage; stored?: StoredItem } | NotStored;

export interface PackageToSend extends PackageTarget {
  kind: PackageKind;
  file: File;
}

export type SendPackage = (
  what: PackageToSend,
  onSent: (bytes: number) => void,
  signal: AbortSignal,
) => Promise<SendEnd>;

function goodEnd(json: unknown, isPlaced: boolean): SendEnd {
  if (isPlaced) {
    const there = AddedThere.safeParse(json);
    return there.success
      ? { ok: true, added: there.data.package, stored: there.data }
      : notStored('unexpected');
  }
  const added = Added.safeParse(json);
  return added.success ? { ok: true, added: added.data } : notStored('unexpected');
}

const FOLDER = { module: 'modules', item: 'items' } as const;

function addressOf({ courseId, place, kind, seen, revision, wasPublished }: PackageToSend): string {
  const within = place ? `/${FOLDER[place.kind]}/${encodeURIComponent(place.id)}` : '';
  const course = `/admin-api/courses/${encodeURIComponent(courseId)}`;
  const query = new URLSearchParams();
  if (seen !== undefined) {
    query.set('seenPackage', seen ?? 'none');
  }
  if (place?.kind === 'module') {
    if (revision !== undefined) {
      query.set('revision', String(revision));
    }
    if (wasPublished !== undefined) {
      query.set('wasPublished', String(wasPublished));
    }
  }
  return `${course}${within}/package/${kind}${query.size > 0 ? `?${query}` : ''}`;
}

/** Sends the zip in one go. The answer comes once the LMS has unpacked and checked it. */
export const sendPackage: SendPackage = async (what, onSent, signal) => {
  const { file } = what;
  const url = addressOf(what);
  const end = await putFile({ url, type: 'application/zip', bytes: file }, onSent, signal);
  if (end.kind === 'answered') {
    return end.good ? goodEnd(end.json, what.place !== undefined) : refusalOf(end);
  }
  return noAnswer(end);
};
