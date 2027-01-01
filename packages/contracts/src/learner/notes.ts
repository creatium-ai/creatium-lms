import { z } from 'zod';
import { manyLines, NO_CONTROL } from '../courses/course.js';
import { NO_HALF_CHARACTER, wholeCharacters } from '../whole-characters.js';

export const MAX_NOTE_LENGTH = 2000;
/** For one person, in all their courses together. A list of notes is never in pages. */
export const MAX_NOTES = 500;
/** The last second that is still written with two digits for the hours. */
export const MAX_NOTE_SECONDS = 359_999;

/** Kept as it was typed. Only a note with nothing in it is not one. */
export const NoteText = z
  .string()
  .max(MAX_NOTE_LENGTH)
  .refine((text) => text.trim() !== '', 'A note needs some words')
  .refine(manyLines, NO_CONTROL)
  .refine(wholeCharacters, NO_HALF_CHARACTER);

/** The moment of the video it is about. Null for a note without one. */
const NoteSeconds = z.int().min(0).max(MAX_NOTE_SECONDS).nullable();

/** A note a person wrote while learning. Nobody else can read it, whatever their role. */
export const LearnerNote = z.object({
  id: z.guid(),
  text: z.string(),
  atSeconds: NoteSeconds,
  /** Counts the changes. A change names the one it was made on. */
  version: z.int().min(1),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /** Null once the person does not see the course any more. `isOpen`: they can go into it. */
  course: z.object({ id: z.guid(), title: z.string(), isOpen: z.boolean() }).nullable(),
  /**
   * Null for a lesson they do not see any more. Without an id it is the course itself, which was
   * never divided into lessons.
   */
  lesson: z.object({ id: z.guid().nullable(), title: z.string() }).nullable(),
});
export type LearnerNote = z.infer<typeof LearnerNote>;

/** In the order of the courses and of what is in them. */
export const LearnerNotes = z.object({ items: z.array(LearnerNote) });
export type LearnerNotes = z.infer<typeof LearnerNotes>;

/** One lesson. Without `itemId` it is a course that was never divided. */
export const NotePlace = z.strictObject({ courseId: z.guid(), itemId: z.guid().optional() });
export type NotePlace = z.infer<typeof NotePlace>;

/** Without a course, all the person's notes. */
export const NotesQuery = NotePlace.partial().refine(
  ({ courseId, itemId }) => courseId !== undefined || itemId === undefined,
  { path: ['courseId'], message: 'A lesson is looked for in its course' },
);
export type NotesQuery = z.infer<typeof NotesQuery>;

export const NoteParams = z.object({ noteId: z.guid() });
export type NoteParams = z.infer<typeof NoteParams>;

/** The sender picks the id, so a note that is sent twice is kept once. */
export const NewNoteBody = NotePlace.extend({
  id: z.guid(),
  text: NoteText,
  atSeconds: NoteSeconds,
});
export type NewNoteBody = z.infer<typeof NewNoteBody>;

const version = z.int().min(1).max(2_147_483_646);

export const ChangeNoteBody = z.strictObject({ text: NoteText, atSeconds: NoteSeconds, version });
export type ChangeNoteBody = z.infer<typeof ChangeNoteBody>;

/** Which version the person saw when they deleted it. */
export const DeleteNoteQuery = z.strictObject({
  version: z.coerce.number().pipe(version),
});
export type DeleteNoteQuery = z.infer<typeof DeleteNoteQuery>;
