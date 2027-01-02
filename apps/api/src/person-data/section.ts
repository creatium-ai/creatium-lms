/**
 * A column of the page: the name in the row, and the words above it. `before` is another name in
 * the row, which is shown instead where it has a value.
 */
export type Column = readonly [name: string, words: string, before?: string];

export interface Section {
  title: string;
  /** What the page shows. A section without any says how many there are, and where. */
  columns: readonly Column[];
}

export const SINCE: Column = ['created_at', 'Since'];
export const HOW: Column = ['source', 'How'];
export const COURSE: Column = ['course', 'Course'];
export const DUE: Column = ['due_at', 'Due'];
export const PATH: Column = ['path', 'Learning path'];
export const CHANGED: Column = ['updated_at', 'Last changed'];
export const SERVICE: Column = ['source', 'Service'];
export const ANSWER: Column = ['granted', 'Agreed'];
