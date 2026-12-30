import { MAX_PAGE_LENGTH, type PageMark } from '@open-lms/contracts';

/** What does not fit, and how to write it instead. */
export interface Problem {
  line: number;
  message: string;
}

/** A part of a page while it is read: as in the contract, and also a note that stands in it. */
export interface Node {
  type: string;
  attrs?: Record<string, unknown>;
  content?: Node[];
  text?: string;
  marks?: PageMark[];
  note?: string;
}

/** What came with something that was read: what is wrong in it, and each note on an unseen part. */
export interface Found {
  problems: Problem[];
  notes: string[];
}

export interface Read extends Found {
  line: number;
  node: Node;
}

/**
 * How many parts a page can hold when each is as small as this one. With more it is too long
 * whatever they are, so nobody has to read on.
 */
export const mostOf = (smallest: Node): number => MAX_PAGE_LENGTH / JSON.stringify(smallest).length;

/** Everything found in the parts of a whole. */
export const foundIn = (parts: readonly Found[]): Found => ({
  problems: parts.flatMap(({ problems }) => problems),
  notes: parts.flatMap(({ notes }) => notes),
});

/** In place of something a page cannot hold. It never gets on a page: it comes with a problem. */
export const refused = (line: number, message: string): Read => ({
  line,
  node: { type: 'refused' },
  problems: [{ line, message }],
  notes: [],
});
