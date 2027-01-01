/** A column of the page: the name in the row, and the words above it. */
export type Column = readonly [name: string, words: string];

export interface Section {
  title: string;
  /** What the page shows. A section without any says how many there are, and where. */
  columns: readonly Column[];
}

export const SINCE: Column = ['created_at', 'Since'];
export const HOW: Column = ['source', 'How'];
export const COURSE: Column = ['course', 'Course'];
export const SCORE: Column = ['score', 'Score (0 to 100)'];
export const SKILL: Column = ['skill', 'Skill'];
export const LEVEL: Column = ['level', 'Level'];
export const DUE: Column = ['due_at', 'Due'];
export const PATH: Column = ['path', 'Learning path'];
export const CHANGED: Column = ['updated_at', 'Last changed'];
export const SERVICE: Column = ['source', 'Service'];
export const ANSWER: Column = ['granted', 'Agreed'];
