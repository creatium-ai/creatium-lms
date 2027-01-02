'use client';

import type { AddCoursePartsBody } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import type { CourseModules } from '../../../../../../_api/course-shape';
import { addPartsAction, type AddPartsAnswer } from '../../../_actions/add-parts';
import { calledIn, draftOf, type Draft } from '../../draft';
import { inModule, type Ready } from '../../usePackageItem';
import type { NewFilesOptions } from '../useNewFiles';
import { isSourceChanged, PARTS_COPY as C, partsRefused } from './parts-copy';
import { countOf, type Source, type Ticked } from './source';
import { useSource } from './useSource';

type Options = Omit<NewFilesOptions, 'wentIn'>;
type IsReady = Extract<Ready, { ok: true }>;

const LOST: AddPartsAnswer = { kind: 'uncertain' };

const idsIn = (draft: Draft): Set<string> =>
  new Set(draft.flatMap(({ items }) => items.flatMap(({ id }) => id ?? [])));

/** Shows the course with the copies in it, and says so at the first of them. */
function tellAdded({ onUploaded }: Options, before: Draft, stored: CourseModules): void {
  const known = idsIn(before);
  const now = draftOf(stored);
  const isNew = ({ id }: { id: string | null }) => id !== null && !known.has(id);
  const added = now.flatMap(({ items }) => items.filter(isNew));
  const first = added.at(0);
  const home = now.find(({ items }) => items.some((item) => item === first));
  if (first && home) {
    onUploaded(first, calledIn(now, home), added.length);
  }
}

/** The place is saved first, as for an upload. Null when that was refused, which the page says. */
async function placeFor({ draft, module, packages, onInto, onClose }: Options) {
  const ready = await packages.ready();
  if (!ready.ok) {
    onClose();
    ready.tell();
    return null;
  }
  const moduleId = inModule(draft, module).idIn(ready.saved) ?? '';
  if (ready.saved) {
    packages.take(ready.saved);
    onInto(moduleId);
  }
  return { ready, moduleId };
}

const bodyOf = (
  source: Source,
  ticked: Ticked,
  { saved, revision = 0 }: IsReady,
  wasPublished: boolean,
): AddCoursePartsBody => ({
  fromCourseId: source.id,
  fromRevision: source.revision,
  moduleIds: [...ticked.modules],
  itemIds: [...ticked.lessons],
  revision: saved?.revision ?? revision,
  wasPublished,
});

type From = ReturnType<typeof useSource>;
type NotAdded = Exclude<AddPartsAnswer, { kind: 'added' }>;

/** Saves the place, sends what is chosen, and shows what came of it. Null: it is all done. */
async function sendParts(options: Options, from: From, source: Source): Promise<NotAdded | null> {
  const { draft, packages, onClose } = options;
  const place = await placeFor(options);
  if (!place) {
    return null;
  }
  const { ready, moduleId } = place;
  const { courseId, saved } = ready;
  const body = bodyOf(source, from.ticked, ready, packages.isLive ?? false);
  const answer = await addPartsAction({ courseId, moduleId }, body).catch(() => LOST);
  if (answer.kind === 'added') {
    packages.take(answer.modules);
    tellAdded(options, saved ? draftOf(saved) : draft, answer.modules);
    onClose();
    return null;
  }
  if (answer.kind === 'refused' && isSourceChanged(answer.failure)) {
    await from.again();
    return answer;
  }
  // The course behind this dialog may be another by now.
  const stored = await packages.read(courseId);
  if (stored) {
    packages.take(stored);
  }
  return answer;
}

/** Taking modules and lessons from another course: choosing them, and adding the copies. */
export function useCourseParts(options: Options) {
  const { packages } = options;
  const from = useSource();
  const [isBusy, setBusy] = useState(false);
  const [issue, setIssue] = useState<string | null>(null);
  const isSending = useRef(false);
  const source = from.view.kind === 'ready' ? from.view.source : null;
  const count = countOf(source, from.ticked);
  const add = async (): Promise<void> => {
    if (isSending.current || !source || count === 0) {
      return;
    }
    isSending.current = true;
    setBusy(true);
    setIssue(null);
    const answer = await sendParts(options, from, source);
    if (answer) {
      setIssue(answer.kind === 'uncertain' ? C.lost : partsRefused(answer.failure));
    }
    isSending.current = false;
    setBusy(false);
  };
  const pick: From['pick'] = (course) => {
    setIssue(null);
    return from.pick(course);
  };
  const note = packages.isLive ? C.live : packages.note;
  return { ...from, pick, isBusy, issue, count, add, note, not: packages.courseId };
}

export type CourseParts = ReturnType<typeof useCourseParts>;
