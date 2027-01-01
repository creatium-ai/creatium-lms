import type { LearnerNote } from '@open-lms/contracts';
import { looseText } from '@open-lms/maker-ui';

export interface NotesOfCourse {
  /** Null for what was written in courses the person does not see any more. */
  course: LearnerNote['course'];
  notes: LearnerNote[];
}

/** In the order they come, which is the one of the courses. Those without a course are last. */
export function byCourse(notes: readonly LearnerNote[]): NotesOfCourse[] {
  const groups = new Map<string | null, NotesOfCourse>();
  for (const note of notes) {
    const key = note.course?.id ?? null;
    const group = groups.get(key) ?? { course: note.course, notes: [] };
    group.notes.push(note);
    groups.set(key, group);
  }
  return [...groups.values()].sort(
    (one, other) => Number(one.course === null) - Number(other.course === null),
  );
}

/** Notes with these words in them, or in the name of their course or lesson: "cafe" finds Café. */
export function findNotes(notes: readonly LearnerNote[], query: string): LearnerNote[] {
  const wanted = looseText(query.trim());
  return notes.filter(({ text, course, lesson }) =>
    [text, course?.title, lesson?.title].some((words) => looseText(words ?? '').includes(wanted)),
  );
}
