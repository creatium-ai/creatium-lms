import { type MoveInFinished, type MoveInStarted } from '@open-lms/db';
import { ApiError } from '../errors.js';

type Refusal = Exclude<MoveInStarted | MoveInFinished['status'], 'started' | 'finished'>;

const conflict = (message: string) => () => new ApiError('conflict', message);

/** What the admin of a new LMS is told when their old one cannot move in, or cannot open yet. */
export const MOVE_REFUSED: Record<Refusal, () => ApiError> = {
  not_empty: conflict(
    'This LMS already has something in it. Move into one that was just installed.',
  ),
  address_taken: conflict(
    'A company on this LMS already uses the address of the one you are moving. Move into an LMS that was just installed.',
  ),
  not_the_admin: conflict(
    'Your email is not an admin of the LMS you are moving. Set up this LMS with the email you use there.',
  ),
  not_arriving: conflict('There is no move to finish. It was canceled, or it is done already.'),
  incomplete: conflict('Not everything is here yet. Continue the copy, then try again.'),
};
