/** What a person added to lessons, and what lessons saved about them. */
export const SAVED_SECTIONS = {
  collection_entries: {
    title: 'Entries in collections',
    columns: [
      ['lesson', 'Lesson'],
      ['created_at', 'Added'],
      ['updated_at', 'Last changed'],
    ],
  },
  scorm: { title: 'Saved by SCORM lessons', columns: [] },
  cmi5: { title: 'Saved by cmi5 lessons', columns: [] },
  statements: { title: 'Reported by lessons', columns: [] },
  documents: { title: 'Documents saved by lessons', columns: [] },
} as const;
