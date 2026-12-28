import { z } from 'zod';
import { CourseParams } from './course.js';
import { McpProvider } from '../mcp-settings.js';
import { DraftChange } from './draft-changes.js';
import { CourseLink } from './for-assistants.js';
import { PageDoc } from './page.js';

// What an AI assistant wants changed in a published course. It waits until a person who may change
// the course has seen it and applies or discards it.

export const WaitingChangeParams = CourseParams.extend({ changeId: z.guid() });
export type WaitingChangeParams = z.infer<typeof WaitingChangeParams>;

/** The things a change can touch. A side of a change has only those that it is about. */
export const ChangedFacts = z
  .object({
    title: z.string(),
    description: z.string().nullable(),
    objectives: z.array(z.string()),
    category: z.string().nullable(),
    /** The module a lesson stands in, by its name. */
    module: z.string(),
    /** 1 is the first place. */
    position: z.int().min(1),
    url: z.string(),
    page: PageDoc,
  })
  .partial();
export type ChangedFacts = z.infer<typeof ChangedFacts>;

/** Old and new, side by side. `before` is null for something that is not there yet. */
export const ShownChange = z.object({
  before: ChangedFacts.nullable(),
  after: ChangedFacts,
});
export type ShownChange = z.infer<typeof ShownChange>;

const [details, ...others] = DraftChange.options.map((one) => one.shape.kind.value);
export const ChangeKind = z.enum([details, ...others]);
export type ChangeKind = z.infer<typeof ChangeKind>;

export const WaitingChange = z.object({
  id: z.guid(),
  kind: ChangeKind,
  /** The name of what it changes: the course, a module or a lesson. */
  name: z.string(),
  /** Null when whoever asked is no longer there. */
  askedBy: z.string().nullable(),
  assistant: McpProvider,
  askedAt: z.iso.datetime(),
  /** Null when the course is no longer as it was read: then it can only be discarded. */
  shown: ShownChange.nullable(),
});
export type WaitingChange = z.infer<typeof WaitingChange>;

/** The oldest first. */
export const WaitingChanges = z.object({ changes: z.array(WaitingChange) });
export type WaitingChanges = z.infer<typeof WaitingChanges>;

/** What became of it. The same answer again for whoever presses twice. */
export const DecidedChange = z.object({ state: z.enum(['applied', 'discarded']) });
export type DecidedChange = z.infer<typeof DecidedChange>;

/** What an assistant is told in place of what it changed. */
export const ChangeWaits = z.object({
  courseId: z.guid(),
  link: CourseLink,
  waiting: z.object({ id: z.guid(), message: z.string() }),
});
export type ChangeWaits = z.infer<typeof ChangeWaits>;
