import { HOW, COURSE, CHANGED, LEVEL, SCORE, SKILL, type Section } from './section.js';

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
  learning_log: {
    title: 'When they started, came back and completed',
    columns: [['happened_at', 'When'], ['kind', 'What'], COURSE, ['lesson', 'Lesson']],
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
  question_tries: {
    title: 'Answers to the questions of lessons',
    columns: [
      ['number', 'Try'],
      SCORE,
      ['passed', 'Passed'],
      ['started_at', 'Started'],
      ['finished_at', 'Finished'],
    ],
  },
  session_sign_ups: {
    title: 'Classroom sessions',
    columns: [
      ['lesson', 'Lesson'],
      ['starts_at', 'Start'],
      ['place', 'Place'],
      ['state', 'Sign-up'],
      ['joined_at', 'Joined online'],
      ['mark', 'Attendance'],
    ],
  },
  assignment_hand_ins: {
    title: 'Work handed in for assignments',
    columns: [
      ['number', 'Version'],
      ['handed_in_at', 'Handed in'],
      ['decision', 'Review'],
      SCORE,
      ['reviewed_at', 'Reviewed'],
    ],
  },
  corrected_scores: {
    title: 'Scores that a trainer corrected',
    columns: [['number', 'Correction'], SCORE, ['corrected_at', 'Corrected']],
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
    columns: [SKILL, LEVEL, HOW, CHANGED],
  },
  skill_plans: {
    title: 'Skill plans',
    columns: [SKILL, ['target_level', 'Target level'], ['state', 'Status'], CHANGED],
  },
  skill_plan_history: {
    title: 'Skill plan history',
    columns: [SKILL, ['by', 'By'], LEVEL, ['note', 'Note'], ['created_at', 'When']],
  },
  collection_entries: {
    title: 'Entries in collections',
    columns: [['lesson', 'Lesson'], ['created_at', 'Added'], CHANGED],
  },
  scorm: { title: 'Saved by SCORM lessons', columns: [] },
  cmi5: { title: 'Saved by cmi5 lessons', columns: [] },
  statements: { title: 'Reported by lessons', columns: [] },
  documents: { title: 'Documents saved by lessons', columns: [] },
};
