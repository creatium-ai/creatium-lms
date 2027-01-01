/** A column of the page: the name in the row, and the words above it. */
export type Column = readonly [name: string, words: string];

export interface Section {
  title: string;
  /** What the page shows. A section without any says how many there are, and where. */
  columns: readonly Column[];
}
