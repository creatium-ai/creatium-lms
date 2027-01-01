import { type AttemptState } from './attempt-state.js';

/**
 * `wrong_rule`: the course is not completed this way. `changed`: asking again settles it.
 * `superseded`: the course was launched again, so this player's reports no longer count.
 * `item_not_found`: the course is there, and this item was taken out of it.
 */
export type AttemptRefusal =
  | 'not_found'
  | 'not_enrolled'
  | 'not_published'
  | 'item_not_found'
  | 'access_ended'
  | 'wrong_rule'
  | 'changed'
  | 'superseded';

export type AttemptResult = { status: 'ok'; attempt: AttemptState } | { status: AttemptRefusal };
