import type { LtiOtherLms, LtiSharedCourse } from '@open-lms/contracts';
import { CHANGE_REASONS, type ChangeReason } from '../../sign-in/_copy/reasons';

export const TITLE = 'Courses for another LMS (LTI 1.3)';
export const LEAD =
  'People open a course of yours from another LMS, without a second sign-in. They see only that course.';
export const LIST_LABEL = 'Courses for another LMS';
export const ROWS = 'courses for another LMS';
export const EMPTY = {
  title: 'No courses shared yet',
  body: 'Share one when another LMS should open it.',
} as const;

export const ADD = {
  button: 'Share a course',
  title: 'Share a course with another LMS',
  lead: 'After this you get our addresses to enter there.',
  submit: 'Share course',
  busy: 'Sharing',
  draft: 'This course is a draft. Publish it first, or choose another.',
  noName: 'Enter the name of the other LMS.',
  missing: 'Choose a course.',
} as const;
export const COURSE = 'Course';

export const MENU = {
  addresses: 'Our addresses',
  connect: 'Set up',
  remove: 'Remove',
} as const;
export const menuLabel = (name: string): string => `Actions for ${name}`;

/** Whether people can come from there, in one line. */
export function readiness({ otherLms, sendScores }: LtiSharedCourse): string {
  if (otherLms === null) {
    return 'Not ready. Set up the other LMS.';
  }
  return sendScores ? 'Ready. Sends scores back' : 'Ready';
}

export const OURS: readonly {
  part: keyof LtiSharedCourse['ours'];
  label: string;
  copy: string;
}[] = [
  { part: 'loginUrl', label: 'Login address, or OIDC login URL', copy: 'Copy login address' },
  {
    part: 'launchUrl',
    label: 'Launch address, also the redirect and target link URL',
    copy: 'Copy launch address',
  },
  { part: 'jwksUrl', label: 'Key address, or public keyset URL', copy: 'Copy key address' },
];
export const addressesTitle = (name: string): string => `Our addresses for ${name}`;
export const ADDRESSES_LEAD =
  'Enter these at the other LMS, and let it open the course in a new window. Then choose Set up here. None of them is secret.';
export const DONE = 'Done';
export const CANCEL = 'Cancel';

export const CONNECT = {
  lead: 'Copy these from the other LMS, exactly as it shows them.',
  submit: 'Save',
  busy: 'Saving',
  invalid: 'Look at these again. Addresses start with https://',
  scores: 'Send scores back',
  scoresAbout:
    'When somebody finishes, the other LMS gets that, and the course grade if this course has one.',
  ends: 'If you change these later, people who are in the course have to open it again.',
} as const;
export const connectTitle = (name: string): string => `Set up ${name}`;

export const NAME = { label: 'Name of the other LMS', placeholder: 'Partner campus' } as const;
export const OTHER: readonly {
  field: keyof LtiOtherLms;
  label: string;
  placeholder: string;
}[] = [
  {
    field: 'issuer',
    label: 'Issuer, or platform ID',
    placeholder: 'https://campus.example.org',
  },
  { field: 'clientId', label: 'Client ID', placeholder: 'a1b2c3' },
  { field: 'deploymentId', label: 'Deployment ID', placeholder: '1' },
  {
    field: 'authenticationUrl',
    label: 'Sign-in address, or authentication request URL',
    placeholder: 'https://campus.example.org/auth',
  },
  {
    field: 'tokenUrl',
    label: 'Token address, or access token URL',
    placeholder: 'https://campus.example.org/token',
  },
  {
    field: 'jwksUrl',
    label: 'Key address, or public keyset URL',
    placeholder: 'https://campus.example.org/keys',
  },
];

export const removeTitle = (name: string): string => `Stop sharing with ${name}?`;
export const REMOVE_TEXT =
  'Nobody can open the course from there any more, and people who are in it now are signed out. What they finished is kept.';
export const REMOVE_CONFIRM = 'Stop sharing';
export const SAID = {
  saved: 'The other LMS was saved.',
  removed: 'The course is no longer shared.',
} as const;

const REASONS: Readonly<Record<ChangeReason, string>> = {
  ...CHANGE_REASONS,
  not_allowed: 'You are not allowed to share courses with another LMS.',
  moved: 'Someone else changed this, so nothing was saved. Close this and open it again.',
};
export const reasonText = (reason: ChangeReason, requestId: string | null): string =>
  requestId === null ? REASONS[reason] : `${REASONS[reason]} Reference: ${requestId}`;
