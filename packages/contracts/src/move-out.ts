import { z } from 'zod';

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

/** What the new LMS sends. It is in the body, never in an address: those end up in logs. */
export const ConnectMoveBody = z.strictObject({ code: Secret });
export type ConnectMoveBody = z.infer<typeof ConnectMoveBody>;

/** The key replaces the code for the rest of this move. */
export const ConnectMoveResponse = z.object({ key: Secret, company: z.string() });
export type ConnectMoveResponse = z.infer<typeof ConnectMoveResponse>;

export const MoveKeyBody = z.strictObject({ key: Secret });
export type MoveKeyBody = z.infer<typeof MoveKeyBody>;
