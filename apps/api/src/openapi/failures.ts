import { type ErrorCode } from '@open-lms/contracts';
import { ApiError } from '../errors.js';
import { type RouteShapes } from '../http/route-shapes.js';
import { type DescribedAccess } from './access.js';

/** The failures a route can answer, one entry per status. */
export interface Failure {
  status: number;
  codes: ErrorCode[];
}

const MEANING: Partial<Record<ErrorCode, string>> = {
  validation_failed: 'the input is not valid, and `details` names each field.',
  bad_json: 'the body is not JSON that can be read.',
  payload_too_large: 'the body, or the file that is asked for, is too large.',
  unauthenticated: 'no sign-in was sent, or it is not valid or has ended.',
  sign_in_again: 'the sign-in is too old for this change, so sign in again first.',
  forbidden: 'the person does not hold the permission.',
  not_registered: 'nobody has added this person.',
  email_not_verified: 'the email of this sign-in is not verified yet.',
  deactivated: 'the account is deactivated.',
  company_closed: 'the operator closed this organization.',
  company_changed:
    'the page was made for another LMS of this account. Reload it; nothing was changed.',
  invite_not_accepted: 'the invite is not for this account, which opens one LMS here.',
  company_people_limit: 'the organization cannot add that many people.',
  company_storage_limit: 'the files would exceed the organization’s storage limit.',
  company_categories_limit: 'the organization has as many course categories as it can.',
  auth_unavailable: 'the sign-in cannot be checked right now.',
  database_unavailable:
    'the database is too busy or away. Look at what is saved before sending a change again.',
  not_found: 'what the request names is not there.',
  conflict: 'the change clashes with what is stored.',
  provider_unavailable: 'the connected system did not answer.',
  storage_unavailable: 'files cannot be stored or read right now.',
  course_circle: 'finishing the courses would lead back to the first, and `details` names them.',
  modules_changed: 'someone else changed the modules, so nothing was saved.',
  job_changed: 'the job has run again or no longer needs a retry.',
  item_changed:
    'the item was given other content or captions after the upload began, so nothing was replaced.',
  module_full: 'the module holds as many items as it can.',
  course_full: 'the course holds as many items as it can.',
  item_not_openable: 'learners cannot open an item yet, and `details` names it.',
  library_item_unavailable: 'the library does not offer an item, and `details` says which.',
  lti_unavailable: 'LTI is not set up on this install.',
  unsupported_video: 'the file is not a kind of video this LMS plays.',
  file_missing: 'storage does not have this file, or not all of it.',
  video_unreadable: 'the video is damaged, or its length cannot be read.',
  playback_expired: 'the address no longer plays, so ask for a new one.',
  package_refused: 'the package cannot be used, and `details` says why.',
  move_finishing: 'another LMS is moving here right now, so nothing can be added until it is done.',
  move_waiting:
    'a move to this LMS waits for the old one, so nothing can be added until it goes on.',
  content_unavailable: 'this server is not set up for this kind of course.',
};

// The status comes from the error class itself, so the document cannot disagree with the answers.
const statusOf = (code: ErrorCode): number => new ApiError(code, code).status;

// What the route helper answers for a route declared this way.
function fromTheHelper(
  access: DescribedAccess,
  shapes: RouteShapes,
  hasPathParameter: boolean,
): ErrorCode[] {
  const codes: ErrorCode[] = [];
  // A path parameter that cannot be decoded is refused even when the route gave it no shape.
  if (hasPathParameter || shapes.params || shapes.query || shapes.body || shapes.rawBody) {
    codes.push('validation_failed');
  }
  if (shapes.body) {
    codes.push('bad_json', 'payload_too_large');
  }
  if (access.kind === 'public') {
    return codes;
  }
  codes.push('unauthenticated');
  if (access.kind !== 'signed-in') {
    codes.push('forbidden');
  }
  codes.push(
    'not_registered',
    'email_not_verified',
    'deactivated',
    'company_closed',
    'company_changed',
    'auth_unavailable',
    'database_unavailable',
  );
  return codes;
}

/** The helper's failures, then the ones the route says its handler answers (`errors`). */
export function failuresOf(
  access: DescribedAccess,
  shapes: RouteShapes,
  hasPathParameter: boolean,
): Failure[] {
  const codes = [...fromTheHelper(access, shapes, hasPathParameter), ...(shapes.errors ?? [])];
  const byStatus = new Map<number, ErrorCode[]>();
  for (const code of new Set(codes)) {
    const status = statusOf(code);
    byStatus.set(status, [...(byStatus.get(status) ?? []), code]);
  }
  return [...byStatus].map(([status, found]) => ({ status, codes: found }));
}

export const describeFailure = (codes: readonly ErrorCode[]): string =>
  codes.map((code) => `\`${code}\`: ${MEANING[code] ?? 'see the message.'}`).join(' ');
