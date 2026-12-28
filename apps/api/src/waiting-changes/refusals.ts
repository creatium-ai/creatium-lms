import { MAX_WAITING_CHANGES } from '@open-lms/db';
import { ApiError } from '../errors.js';

const conflict = (message: string) => (): ApiError => new ApiError('conflict', message);

/** What an assistant is told whose change cannot wait. */
export const NOT_KEPT = {
  another_waits: conflict(
    'Another change of the same thing already waits in this course, so nothing was saved. A person has to apply or discard that one in the LMS first',
  ),
  too_many: conflict(
    `${MAX_WAITING_CHANGES} changes already wait in this course, so nothing was saved. A person has to apply or discard some of them in the LMS first`,
  ),
  not_published: conflict('The course was unpublished just now, so nothing was saved. Try again'),
  nothing_new: conflict('The course already is as you ask for, so there is nothing to change'),
};

/** What the person is told who applies it. */
export const noLongerFits = conflict(
  'This course was changed after this was asked for, so it cannot be applied. Discard it and ask again',
);
