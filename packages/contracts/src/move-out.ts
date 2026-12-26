import { z } from 'zod';
import { MoveFileQuery } from './move.js';

/** 32 random bytes. Nobody types it: it is copied and pasted. */
const Secret = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export const MOVE_CODE_MINUTES = 60;

/**
 * `code_ready` waits for the new LMS, `code_expired` needs a new code, and `connected` means that
 * a new LMS used the code. While the company is paused nobody can sign in to ask.
 */
export const MoveOutState = z.enum(['none', 'code_ready', 'code_expired', 'connected']);
export type MoveOutState = z.infer<typeof MoveOutState>;

export const MoveOutStatus = z.object({
  state: MoveOutState,
  /** When the code stops working, while it waits. */
  expiresAt: z.iso.datetime().nullable(),
});
export type MoveOutStatus = z.infer<typeof MoveOutStatus>;

/** The only answer that ever holds the code. */
export const NewMoveCode = z.object({ code: Secret, expiresAt: z.iso.datetime() });
export type NewMoveCode = z.infer<typeof NewMoveCode>;

/** A company that is paused for its move, as its admin sees it while everybody is kept out. */
export const PausedMove = z.object({
  organisationId: z.guid(),
  company: z.string(),
  /** When it opens again by itself, if the move is not done by then. */
  opensAt: z.iso.datetime(),
});
export type PausedMove = z.infer<typeof PausedMove>;

/** What the new LMS sends. It is in the body, never in an address: those end up in logs. */
export const ConnectMoveBody = z.strictObject({ code: Secret });
export type ConnectMoveBody = z.infer<typeof ConnectMoveBody>;

/** The key replaces the code for the rest of this move. */
export const ConnectMoveResponse = z.object({ key: Secret, company: z.string() });
export type ConnectMoveResponse = z.infer<typeof ConnectMoveResponse>;

export const MoveKeyBody = z.strictObject({ key: Secret });
export type MoveKeyBody = z.infer<typeof MoveKeyBody>;

/**
 * `mark` names a small file the new LMS has just put in its own storage. When the old LMS sees it
 * too, both keep their files in one place.
 */
export const MoveSizeBody = MoveKeyBody.extend({ mark: z.guid().optional() });
export type MoveSizeBody = z.infer<typeof MoveSizeBody>;

const Count = z.number().int().nonnegative();

/** How much there is to copy. It can be asked before the pause. */
export const MoveSize = z.object({
  /** Names the tables and columns that move. Two LMSs of the same version have the same one. */
  layout: z.string().max(64),
  /** How many rows each table has, by its name. */
  rows: z.record(z.string(), Count),
  files: Count,
  bytes: Count,
  sameStorage: z.boolean(),
});
export type MoveSize = z.infer<typeof MoveSize>;

/** Where a page ended. It goes back as it came, so nobody has to read it. */
const Place = z
  .array(
    z
      .string()
      .max(4096)
      .regex(/^[^\0]*$/),
  )
  .min(1)
  .max(8);

export const MoveRowsBody = z.strictObject({
  key: Secret,
  table: z.string().max(100),
  after: Place.nullable(),
});
export type MoveRowsBody = z.infer<typeof MoveRowsBody>;

/** One page of a table. Every value is as Postgres writes it. */
export const MoveRows = z.object({
  rows: z.array(z.record(z.string(), z.string().nullable())),
  next: z.array(z.string()).nullable(),
});
export type MoveRows = z.infer<typeof MoveRows>;

/** The last file of the page before. A video has no path. */
const FilePlace = z.strictObject({
  of: z.enum(['video', 'scorm', 'cmi5', 'file']),
  id: z.guid(),
  path: z
    .string()
    .max(1024)
    .regex(/^[^\0]*$/),
});

export const MoveFilesBody = z.strictObject({ key: Secret, after: FilePlace.nullable() });
export type MoveFilesBody = z.infer<typeof MoveFilesBody>;

export const MoveFiles = z.object({
  files: z.array(FilePlace.extend({ key: z.string(), size: Count, contentType: z.string() })),
  next: FilePlace.nullable(),
});
export type MoveFiles = z.infer<typeof MoveFiles>;

/** For the rest of a file that broke off, the new LMS sends a `Range` header: `bytes=500-`. */
export const MoveFileBody = z.strictObject({ key: Secret, file: MoveFileQuery });
export type MoveFileBody = z.infer<typeof MoveFileBody>;
