import { ApiError } from '../errors.js';

/** A due date later than now is all a person or a rule can be given. */
export const duePassed = (): ApiError =>
  new ApiError('validation_failed', 'Some of the input is not valid', [
    { path: 'body.due.at', message: 'The due date has to be later than now' },
  ]);

/** `whose` begins the sentence, as "This person’s due date". */
export const dueMoved = (whose = 'This due date'): ApiError =>
  new ApiError('conflict', `${whose} was changed meanwhile. Look at it again.`, [
    { path: 'body.dueWas', message: 'This is not the due date any more' },
  ]);

/** What a whole category gives is changed for all its courses at once. */
export const byCategory = (): ApiError =>
  new ApiError(
    'conflict',
    'This course comes with its category. Change the rule of the category.',
    [{ path: 'params.ruleId', message: 'A category gives this' }],
  );

/** A removal confirmed against an older due date must be reviewed and sent again. */
export const deleteDueMoved = (): ApiError =>
  new ApiError('conflict', 'The due date changed. Review it before removing the assignment.', [
    { path: 'query.dueWas', message: 'This is not the due date any more' },
  ]);
