import type { LearnerNote } from '@open-lms/contracts';
import { COURSE_ID } from './learning';

export const NOTE_ID = '7a8b9c0d-1e2f-4a3b-8c5d-6e7f8a9b0c1d';

/** A note on a course of one lesson, at 1:23 of its video, unless told otherwise. */
export function learnerNote(over: Partial<LearnerNote> = {}): LearnerNote {
  return {
    id: NOTE_ID,
    text: 'Ask about the oven',
    atSeconds: 83,
    version: 1,
    createdAt: '2026-12-31T10:00:00.000Z',
    updatedAt: '2026-12-31T10:00:00.000Z',
    course: { id: COURSE_ID, title: 'Fire safety at work', isOpen: true },
    lesson: { id: null, title: 'Fire safety at work' },
    ...over,
  };
}
