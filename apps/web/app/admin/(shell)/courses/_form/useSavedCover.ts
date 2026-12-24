'use client';

import type { PictureBody } from '@open-lms/contracts';
import { useState } from 'react';
import { changeCourseAction, sendPictureAction } from '../_actions/actions';
import type { SaveResult } from '../_actions/change';
import { addressOf } from '../_cover/own-picture';
import { loadedPictureOf, withPhoto, type Pictured } from '../_cover/picture';
import { rulesToSave, type FormRules, type FormValues } from './course-form';

/** A saved course, with the picture it has now. */
export type SavedCourse = Pictured & { id: string };

const UNANSWERED: SaveResult = { kind: 'unreachable' };

/** Keeps the picture of a course nobody chose one for as it was, when its name changes. */
function keepPicture(course: SavedCourse, values: FormValues): FormValues {
  const hasOne = Boolean(course.coverPhoto) || loadedPictureOf(course) !== null;
  return hasOne || values.title === course.title ? values : withPhoto(values, course.title);
}

/** The picture of a saved course while it is changed, and saving it with the rest. */
export function useSavedCover(course: SavedCourse, rules: FormRules, initial: FormValues) {
  const [upload, setUpload] = useState<PictureBody | null>(null);
  const own = addressOf(upload) ?? loadedPictureOf(course);
  /** What is chosen now: here, or before. */
  const photoOf = ({ coverPhoto }: FormValues): string =>
    coverPhoto || (own === null ? (course.coverPhoto ?? '') : '');

  const save = async (values: FormValues): Promise<SaveResult> => {
    const result = await changeCourseAction(course.id, {
      values: keepPicture(course, values),
      rules: rulesToSave(rules, initial, values),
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
  return { own, photoOf, setUpload, hasUpload: upload !== null, save };
}
