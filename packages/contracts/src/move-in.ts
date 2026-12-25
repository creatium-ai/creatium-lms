import { z } from 'zod';
import { ConnectMoveBody } from './move-out.js';

/** What the admin of a new LMS pastes: where the old one is, and the code it gave. */
export const MoveInBody = ConnectMoveBody.extend({ address: z.string().trim().min(1).max(2048) });
export type MoveInBody = z.infer<typeof MoveInBody>;

/** Why a copy stopped. `broken` is anything that went wrong here: the log says what. */
export const MoveInTrouble = z.enum([
  'gone',
  /** In the last step, the old LMS has not answered for a while. It is still asked. */
  'later',
  'not_an_lms',
  'not_allowed',
  'not_paused',
  'file_missing',
  'file_stuck',
  'other_version',
  'locked_key',
  'not_empty',
  'address_taken',
  'not_the_admin',
  'not_arriving',
  'incomplete',
  'broken',
]);
export type MoveInTrouble = z.infer<typeof MoveInTrouble>;

const Progress = z.object({
  copied: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
});

/**
 * `connected` waits for the admin to start. In `finishing` the old LMS is asked to close, and
 * from then on the move can be canceled only if the old LMS cancels it first. In `canceling` the
 * copied files go, and after that another move can begin. Once the company is open here there is
 * no move.
 */
export const MoveInStatus = z.object({
  step: z.enum(['none', 'connected', 'copying', 'finishing', 'opening', 'canceling']),
  company: z.string().nullable(),
  trouble: MoveInTrouble.nullable(),
  /** For `file_missing` and `file_stuck`: what the admin knows the file by. */
  file: z.string().nullable(),
  rows: Progress,
  files: Progress,
  bytes: z.number().int().nonnegative(),
});
export type MoveInStatus = z.infer<typeof MoveInStatus>;

export const MoveInCanceled = z.object({
  /** False: the old LMS could not be told. It opens by itself when its time limit is over. */
  oldLmsKnows: z.boolean(),
});
export type MoveInCanceled = z.infer<typeof MoveInCanceled>;
