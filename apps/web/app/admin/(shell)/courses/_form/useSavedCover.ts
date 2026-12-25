'use client';

import type { PictureBody } from '@open-lms/contracts';
import { useState } from 'react';
import { changeCourseAction, sendPictureAction } from '../_actions/actions';
import type { SaveResult } from '../_actions/change';
import { addressOf } from '../_cover/own-picture';
import { defaultPhotoOf, loadedPictureOf, type Pictured } from '../_cover/picture';
import { rulesToSave, type FormRules, type FormValues } from './course-form';

/** A saved course, with the picture it has now. */
export type SavedCourse = Pictured & { id: string };

const UNANSWERED: SaveResult = { kind: 'unreachable' };

/** The photo a course nobody chose one for shows now. It would change with the course's name. */
function shownPhoto(course: SavedCourse, values: FormValues): string | undefined {
  const hasOne = Boolean(course.coverPhoto) || loadedPictureOf(course) !== null;
  return hasOne || values.title === course.title ? undefined : defaultPhotoOf(course.title)?.name;
}

/** The picture of a saved course while it is changed, and saving it with the rest. */
export function useSavedCover(course: SavedCourse, rules: FormRules, initial: FormValues) {
  const [upload, setUpload] = useState<PictureBody | null>(null);
  const [made, setMade] = useState<string | null>(null);
  const own =
    addressOf(upload) ?? loadedPictureOf({ ...course, coverVersion: made ?? course.coverVersion });
  /** What is chosen now: here, or before. */
  const photoOf = ({ coverPhoto }: FormValues): string =>
    coverPhoto || (own === null ? (course.coverPhoto ?? '') : '');

  const save = async (values: FormValues): Promise<SaveResult> => {
    const result = await changeCourseAction(course.id, {
      values,
      rules: rulesToSave(rules, initial, values),
      shownPhoto: shownPhoto(course, values),
    });
    if (result.kind !== 'saved' || upload === null || values.coverPhoto !== '') {
      return result;
    }
    const sent = await sendPictureAction(course.id, upload).catch(() => UNANSWERED);
    if (sent.kind === 'saved') {
      return result;
    }
    return sent.kind === 'no_picture' ? sent : { kind: 'no_picture' };
  };
  /** A picture was made, and it is the course's own already. */
  const showMade = (version: string) => {
    setUpload(null);
    setMade(version);
  };
  return { own, photoOf, setUpload, showMade, hasUpload: upload !== null, save };
}
