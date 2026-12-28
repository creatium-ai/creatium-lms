'use client';

import type { PictureBody } from '@open-lms/contracts';
import { useState } from 'react';
import { changeCourseAction, sendPictureAction } from '../_actions/actions';
import type { SaveResult } from '../_actions/change';
import { addressOf } from '../_cover/own-picture';
import { defaultPhotoOf, loadedPictureOf, type Pictured } from '../_cover/picture';
import { rulesToSave, type FormValues } from './course-form';
import type { SeenForm } from './seen-form';
import { isUncertain, type useSeenForm } from './useSeenForm';
import { useShownCategory } from './useShownCategory';

/** A saved course, with the picture it has now. */
export type SavedCourse = Pictured & { id: string; updatedAt: string };

const UNANSWERED: SaveResult = { kind: 'unreachable' };

/** The photo a course nobody chose one for shows now. It would change with the course's name. */
function shownPhoto(course: SavedCourse, values: FormValues): string | undefined {
  const hasOne = Boolean(course.coverPhoto) || loadedPictureOf(course) !== null;
  return hasOne || values.title === course.title ? undefined : defaultPhotoOf(course.title)?.name;
}

/** A local upload or preview takes precedence over the picture already on the course. */
function useCoverChoice(course: SavedCourse) {
  const [upload, setUpload] = useState<PictureBody | null>(null);
  const [made, setMade] = useState<string | null>(null);
  const seen = made === null ? course : { ...course, coverVersion: made };
  const own = addressOf(upload) ?? loadedPictureOf(seen);
  /** What is chosen now: here, or before. */
  const photoOf = ({ coverPhoto }: FormValues): string =>
    coverPhoto || (own === null ? (course.coverPhoto ?? '') : '');
  /** A picture was made, and it is the course's own already. */
  const showMade = (version: string) => {
    setUpload(null);
    setMade(version);
  };
  return { seen, own, photoOf, upload, setUpload, showMade };
}

/** Which picture the form knows of. One of its own may be stored since, when that got no answer. */
const pictureSeen = ({ coverVersion = null }: SavedCourse, isPictureLost: boolean) => ({
  coverVersion,
  ...(isPictureLost ? { coverBefore: coverVersion } : {}),
});

/** The picture of a saved course while it is changed, and saving it with the rest. */
export function useSavedCover(
  { course, rules, initial }: SeenForm,
  opened: ReturnType<typeof useSeenForm>['asked'],
) {
  const [knownAt, setKnownAt] = useState(course.updatedAt);
  const category = useShownCategory(initial.category, knownAt);
  const { seen, upload, ...choice } = useCoverChoice(course);
  const [isPictureLost, setIsPictureLost] = useState(false);
  const asked = { ...opened, ...pictureSeen(seen, isPictureLost) };

  const save = async (values: FormValues): Promise<SaveResult> => {
    const result = await changeCourseAction(course.id, {
      values,
      rules: rulesToSave(rules, [initial, ...opened.unanswered], values),
      shownPhoto: shownPhoto(seen, values),
      ...category.asked,
      opened: asked,
    }).catch(() => UNANSWERED);
    category.hear(result, values.category);
    if (result.kind === 'saved') {
      setKnownAt((before) => result.updatedAt ?? before);
    }
    // What they saved is seen now. While a category of ours may be stored, it still has to be asked.
    if (result.kind === 'changed_meanwhile' && category.asked.unansweredSince === undefined) {
      setKnownAt((before) => result.now?.course.updatedAt ?? before);
    }
    if (result.kind !== 'saved' || upload === null || values.coverPhoto !== '') {
      return result;
    }
    const sent = await sendPictureAction(course.id, upload).catch(() => UNANSWERED);
    // Refused the next time, the one before may be stored all the same.
    setIsPictureLost((before) => before || isUncertain(sent));
    if (sent.kind === 'saved') {
      return result;
    }
    const { updatedAt } = result;
    return { kind: 'no_picture', ...(sent.kind === 'no_picture' ? sent : {}), updatedAt };
  };
  return { ...choice, hasUpload: upload !== null, isPictureLost, save };
}
