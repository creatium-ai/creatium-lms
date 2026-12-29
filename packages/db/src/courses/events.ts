/**
 * Something that happens once in a person's learning, or once for each file that takes the place of
 * a video. Ids only, so it can be put in a log.
 */
export interface LearningEvent {
  type: 'attempt_started' | 'video_replaced' | 'lesson_completed' | 'course_completed';
  organisationId: string;
  userId: string;
  courseId: string;
  /** Left out for a course without modules, and when the whole course is completed. */
  itemId?: string;
  attemptId: string;
}

/** Is told what happened once it is saved: never of a change that was taken back. */
export type OnLearned = (events: readonly LearningEvent[]) => void | Promise<void>;

/** What one statement on an attempt says about it, beside the attempt itself. */
export interface ChangeSeen {
  id: string;
  organisationId: string;
  userId: string;
  courseId: string;
  itemId: string | null;
  began: boolean;
  /** It plays another video now, and starts over in it. */
  replaced: boolean;
  /** Only true for the attempt at an item. */
  itemDone: boolean;
}

/** `finished` is the course's own attempt, when this change completed the course. */
export function learningEvents(seen: ChangeSeen, finished: string | undefined): LearningEvent[] {
  const { organisationId, userId, courseId, itemId } = seen;
  const about = { organisationId, userId, courseId };
  const at = { ...about, ...(itemId !== null && { itemId }), attemptId: seen.id };
  return [
    ...(seen.began ? [{ type: 'attempt_started' as const, ...at }] : []),
    ...(seen.replaced ? [{ type: 'video_replaced' as const, ...at }] : []),
    ...(seen.itemDone ? [{ type: 'lesson_completed' as const, ...at }] : []),
    ...(finished ? [{ type: 'course_completed' as const, ...about, attemptId: finished }] : []),
  ];
}
