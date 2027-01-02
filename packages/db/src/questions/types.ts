import { type QuestionOptionJson, type questions } from '../schema.js';

export type QuestionRow = typeof questions.$inferSelect;
export type QuestionKindName = QuestionRow['kind'];

/** A question as an author wrote it. An option without an id is new. */
export interface QuestionValues {
  kind: QuestionKindName;
  text: string;
  options: readonly (Omit<QuestionOptionJson, 'id'> & { id?: string | undefined })[];
  accepted: readonly string[];
  explanation: string | null;
  category: string | null;
}

/** The last question of a page. `at` is when it was added, as text, to the microsecond. */
export interface QuestionListKey {
  at: string;
  id: string;
}

export interface QuestionFilter {
  organisationId: string;
  search?: string;
  category?: string;
  /** True lists what was put away, false what is offered. */
  archived: boolean;
  /** Only these, whether they are archived or not. */
  ids?: string[];
  after?: QuestionListKey;
  limit: number;
}

export type QuestionResult =
  | { status: 'done'; question: QuestionRow }
  | { status: 'not_allowed' }
  | { status: 'not_found' }
  | { status: 'changed_elsewhere' };
