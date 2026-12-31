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
  /** Reads the lessons again and says what came of the change above them. */
  onAnswer: (said: Said) => void;
}

/** Marking one lesson as completed and taking that back, one change at a time. */
export function useLessonMark(lesson: HistoryLesson, marking: LessonMarking) {
  const { courseId, userId, onAnswer } = marking;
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
    const unreachable = { kind: 'unreachable' } as const;
    const result = await change().catch(() => unreachable);
    setSaving(false);
    onAnswer(
      result.kind === 'done'
        ? { ok: true, text: done(result.completed) }
        : { ok: false, text: lessonFailed(result) },
    );
    refreshAfterChange(router);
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
