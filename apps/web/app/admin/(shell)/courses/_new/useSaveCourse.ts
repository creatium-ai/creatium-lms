'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { publishCourseAction } from '../_actions/actions';
import type { PublishResult } from '../_actions/publish';
import { coursePath, publishedPath, publishPath } from '../_course/model';
import type { FieldErrors } from '../_form/course-form';
import type { SeenForm } from '../_form/seen-form';
import type { Problem } from '../_form/useCourseForm';
import { editOf, isChanged, isStored, type Edit } from '../_modules/edit';
import { readStored } from '../_modules/read-stored';
import { packageNote } from '../_modules/package-note';
import { useIsLeft } from '../_modules/useIsLeft';
import { useLive } from '../_modules/useLive';
import type { PackageHost } from '../_modules/usePackageItem';
import { NEW_COPY } from './new-copy';
import type { CourseEnd, SavePart } from './course-end';
import { saveCourse } from './save-course';
import type { NewCourseState } from './useNewCourse';

/** The two ways a new course is finished. */
export type Finishing = 'draft' | 'publish';
export type Saving = Finishing | 'package';

/** Why the last save did not get to its end. */
export type SaveProblem =
  | Extract<CourseEnd, { kind: 'merged' | 'met' }>
  | {
      kind: 'refused';
      problem: Problem;
      part: SavePart;
      /** Lessons that have to be uploaded again, by name. */
      lost?: readonly string[];
    };

const LOST = { kind: 'unreachable' } as const;
const CONFLICT = { kind: 'conflict' } as const;

type Saved = Extract<CourseEnd, { kind: 'saved' }>;

/** Where the saved course is shown, with what came of publishing it as it is here. */
async function placeOf({ id, modules }: Saved, how: Finishing, edit: Edit): Promise<string> {
  if (how === 'draft') {
    return `${coursePath(id)}?added=1`;
  }
  const { revision } = modules ?? edit;
  const result = await publishCourseAction(id, true, revision).catch((): PublishResult => LOST);
  if (result.kind === 'done') {
    return publishedPath(id);
  }
  return `${publishPath(id)}?kept=${result.kind === 'modules_changed' ? 'changed' : '1'}`;
}

const isAboutDetails = ({ title, description, objectives, category }: FieldErrors): boolean =>
  Boolean(title ?? description ?? objectives ?? category);

const problemOf = (end: Exclude<CourseEnd, Saved>): SaveProblem => {
  if (end.kind === 'merged' || end.kind === 'met') {
    return end;
  }
  return end.kind === 'invalid'
    ? { kind: 'refused', problem: CONFLICT, part: 'creation' }
    : { kind: 'refused', problem: end.failure, part: end.part, lost: end.lost };
};

const NOTHING = () => undefined;
type Ended = { ok: true; end: Saved } | { ok: false; tell: () => void };

/** A package needs a draft, but sends the reserved picture only with the last save. */
const pictureFor = ({ picture }: NewCourseState, how: Saving) => ({
  picture: how === 'package' ? null : picture,
  picturePending: picture !== null,
});

function learnPublication(
  end: CourseEnd,
  learn: ReturnType<typeof useLive>['learn'],
  reset: () => void,
): void {
  if (end.kind === 'refused' && end.failure.kind === 'gone') {
    reset();
  } else {
    learn(end);
  }
}

function useSaveFailure(changes: number) {
  const [failed, setFailed] = useState<{ why: SaveProblem; at: number } | null>(null);
  // Merged changes remain relevant until the next save, even if the form changes.
  const holds = ['merged', 'met'].includes(failed?.why.kind ?? '') || failed?.at === changes;
  return { failed: holds ? (failed?.why ?? null) : null, setFailed };
}

/** Saves the new course with what is in it, one save at a time. */
function useSaving(course: NewCourseState) {
  const [saving, setSaving] = useState<Saving | null>(null);
  const { failed, setFailed } = useSaveFailure(course.changes);
  const sending = useRef(false);
  const met = useRef<SeenForm | null>(null);
  const { isLive: wasLive, learn, reset, onPublished } = useLive(false);
  const isLive = wasLive || met.current?.published === true;
  const over = () => {
    sending.current = false;
    setSaving(null);
  };
  /** Busy until `over`, as what comes next belongs to it. */
  const run = async (how: Saving): Promise<Ended> => {
    if (sending.current || course.needsRequired) {
      return { ok: false, tell: sending.current ? NOTHING : course.askRequired };
    }
    sending.current = true;
    setSaving(how);
    setFailed(null);
    const hasContent = how === 'package' || isChanged(course.edit) || course.edit.sent.length > 0;
    const picture = pictureFor(course, how);
    const end = await saveCourse({ ...course, ...picture, met, isLive }, hasContent);
    if (end.kind === 'saved') {
      return { ok: true, end };
    }
    over();
    learnPublication(end, learn, reset);
    if (end.kind === 'invalid' && isAboutDetails(end.errors)) {
      return { ok: false, tell: () => course.refuseDetails(end.errors) };
    }
    return { ok: false, tell: () => setFailed({ why: problemOf(end), at: course.changes }) };
  };
  const startAgain = () => {
    met.current = null;
    reset();
    setFailed(null);
    course.startAgain();
  };
  return { run, over, saving, isLive, onPublished, startAgain, failed };
}

function noteOf({ courseId, edit, needsRequired }: NewCourseState, isLive: boolean): string | null {
  if (needsRequired) {
    return NEW_COPY.requiredFirst;
  }
  return courseId === null ? NEW_COPY.draftFirst : packageNote(isStored(edit), isLive);
}

/** Lets a package go in: the course is saved as a draft first, with the module it goes to. */
function packagesOf(
  course: NewCourseState,
  { run, over, isLive, onPublished }: ReturnType<typeof useSaving>,
) {
  const { courseId, edit } = course;
  const packages: PackageHost = {
    courseId,
    note: noteOf(course, isLive),
    onPublished,
    isDraft: !isLive,
    isLive,
    ready: async () => {
      if (courseId !== null && isStored(edit)) {
        return { ok: true, courseId, saved: null, revision: edit.revision };
      }
      const ended = await run('package');
      if (!ended.ok) {
        return ended;
      }
      over();
      return { ok: true, courseId: ended.end.id, saved: ended.end.modules };
    },
    take: (stored) => course.markEdit(editOf(stored)),
    read: readStored,
    // What is left half sent is on the course's own content page, and not on this one.
    refresh: NOTHING,
  };
  return packages;
}

/**
 * Saves the new course with what is in it, then publishes it when asked. A course that is there
 * but was not published leads to its last step, so trying again cannot make a second one.
 */
export function useSaveCourse(course: NewCourseState) {
  const router = useRouter();
  const isLeft = useIsLeft();
  const saver = useSaving(course);
  const save = async (how: Finishing) => {
    const ended = await saver.run(how);
    if (!ended.ok) {
      ended.tell();
      return;
    }
    course.forget();
    const place = await placeOf(ended.end, how, course.edit);
    // Busy until the next page is there. Whoever left while it was being saved stays away.
    if (!isLeft.current) {
      router.push(place);
    }
  };
  const { saving, failed, isLive, startAgain } = saver;
  return { save, saving, failed, isLive, startAgain, packages: packagesOf(course, saver) };
}
