'use client';

import type { LessonHistory } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { refreshAfterChange } from '../../../../_update/old-page';
import { markLessonAction, unmarkLessonAction } from '../_actions/lesson-mark-actions';
import type { LessonMarkResult } from '../_actions/lesson-mark';
import { lessonFailed, lessonMarked, lessonUndone } from './lesson-mark-copy';

export type HistoryLesson = LessonHistory['items'][number];

export interface Said {
  ok: boolean;
  text: string;
}

export interface LessonMarking {
  courseId: string;
  userId: string;
  /** The course stands as completed, and an undo leaves it so. */
  isCourseCompleted: boolean;
  /** Says what came of the change above the lessons. */
  onAnswer: (said: Said) => void;
  /** Reads the lessons again. What is typed in one of them stays unless that lesson has a mark now. */
  readAgain: () => void;
}

const LOST = { kind: 'unreachable' } as const;

/** Marking one lesson as completed and taking that back, one change at a time. */
export function useLessonMark(lesson: HistoryLesson, marking: LessonMarking) {
  const { courseId, userId, onAnswer, readAgain } = marking;
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const who = { courseId, userId, itemId: lesson.id };

  const send = async (
    change: () => Promise<LessonMarkResult>,
    done: (completed: boolean) => string,
  ): Promise<void> => {
    if (saving) {
      return;
    }
    setSaving(true);
    const result = await change().catch(() => LOST);
    setSaving(false);
    if (result.kind === 'done') {
      onAnswer({ ok: true, text: done(result.completed) });
      readAgain();
      refreshAfterChange(router);
      return;
    }
    // Nothing is saved: a refresh would only take away the reason they typed.
    onAnswer({ ok: false, text: lessonFailed(result) });
    if (result.kind === 'conflict') {
      readAgain();
    }
  };

  return {
    saving,
    mark: (reason: string) =>
      send(
        () => markLessonAction(who, reason),
        () => lessonMarked(lesson.title),
      ),
    undo: (markId: string) =>
      send(
        () => unmarkLessonAction(who, markId),
        (completed) => lessonUndone(lesson.title, completed),
      ),
  };
}
