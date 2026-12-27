import { type LtiToolUse } from '@open-lms/db';
import { ApiError } from '../errors.js';

const counted = (count: number, one: string, many: string): string[] =>
  count === 0 ? [] : [`${count} ${count === 1 ? one : many}`];

/** Why a tool stays: how many courses and library items still open it. */
export function toolInUse({ courses, libraryItems }: LtiToolUse): ApiError {
  const used = [
    ...counted(courses, 'course', 'courses'),
    ...counted(libraryItems, 'library item', 'library items'),
  ].join(' and ');
  const rest =
    courses + libraryItems === 1 ? 'opens this tool; change it' : 'open this tool; change them';
  return new ApiError('conflict', `${used} ${rest} first`);
}
