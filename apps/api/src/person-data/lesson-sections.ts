import { HOW, COURSE, CHANGED, type Section } from './section.js';

/** What somebody did in lessons, and what came of it. */
export const LESSON_SECTIONS: Readonly<Record<string, Section>> = {
  attempts: {
    title: 'Attempts',
    columns: [
      COURSE,
      ['lesson', 'Lesson'],
      ['number', 'Attempt'],
      ['progress', 'Progress (0 to 1)'],
      ['time_spent_seconds', 'Time spent (seconds)'],
      ['started_at', 'Started'],
      ['completed_at', 'Completed'],
    ],
  },
  lessons_marked_complete: {
    title: 'Lessons marked as completed by hand',
    columns: [COURSE, ['lesson', 'Lesson'], ['marked_at', 'Marked']],
  },
  lesson_notes: {
    title: 'Your own notes',
    columns: [
      ['created_at', 'Written'],
      COURSE,
      ['lesson', 'Lesson'],
      ['at_seconds', 'Second of the video'],
      ['text', 'Note'],
    ],
  },
  practice_scores: {
    title: 'Scores with coaches and roleplays',
    columns: [
      ['score', 'Score (0 to 1)'],
      ['recorded_at', 'Recorded'],
    ],
  },
  assignment_hand_ins: {
    title: 'Work handed in for assignments',
    columns: [
      ['number', 'Version'],
      ['handed_in_at', 'Handed in'],
      ['decision', 'Review'],
      ['score', 'Score (0 to 100)'],
      ['reviewed_at', 'Reviewed'],
    ],
  },
  corrected_scores: {
    title: 'Scores that a trainer corrected',
    columns: [
      ['number', 'Correction'],
      ['score', 'Score (0 to 100)'],
      ['corrected_at', 'Corrected'],
    ],
  },
  assignment_files: {
    title: 'Files handed in for assignments',
    columns: [
      ['name', 'File'],
      ['content_type', 'Kind'],
      ['created_at', 'Sent'],
    ],
  },
  reviews_given: {
    title: 'Reviews of the work of other learners',
    columns: [
      ['lesson', 'Lesson'],
      ['sent_at', 'Sent'],
    ],
  },
  outside_tool_scores: {
    title: 'Scores in outside tools',
    columns: [
      ['score_given', 'Score'],
      ['score_maximum', 'Out of'],
      ['scored_at', 'Scored'],
    ],
  },
  earlier_outside_tool_scores: {
    title: 'Scores in outside tools before a renewal',
    columns: [
      ['score_given', 'Score'],
      ['score_maximum', 'Out of'],
      ['scored_at', 'Scored'],
    ],
  },
  skill_levels: {
    title: 'Skill levels',
    columns: [['skill', 'Skill'], ['level', 'Level'], HOW, CHANGED],
  },
  scorm: { title: 'Saved by SCORM lessons', columns: [] },
  cmi5: { title: 'Saved by cmi5 lessons', columns: [] },
  statements: { title: 'Reported by lessons', columns: [] },
  documents: { title: 'Documents saved by lessons', columns: [] },
};
