import {
  WEBHOOK_LIMITS,
  type WebhookDelivery,
  type WebhookEvent,
  type WebhookFailure,
} from '@open-lms/contracts';
import { CHANGE_REASONS, type ChangeReason } from '../sign-in/_copy/reasons';

export const WEBHOOKS_PATH = '/admin/settings/webhooks';
export const ROWS = 'webhooks';
export const LEAD =
  'Tell another system when somebody gets a course, finishes it or gets a certificate. A message has a random id for the person, the name of the course and the time: no names, emails or scores.';
export const FULL = `You have ${WEBHOOK_LIMITS.webhooks} webhooks, which is the most there can be.`;
export const NEEDS_KEY =
  'This server has no key to keep a secret with yet, so no webhook can be added. Ask whoever runs it to set CONNECTOR_SECRETS_KEY.';
export const SECRET_LOST =
  'Nothing is sent: the key of this server was changed, and the secret cannot be read any more. Make a new secret and put it into your other system.';
export const ADDON_OFF =
  'Nothing is sent: the add-on it belongs to is paused, or your server does not allow it. Messages wait for three days.';
export const EMPTY = { title: 'No webhooks', body: 'Nothing is sent to other systems.' } as const;
export const CANCEL = 'Cancel';

export const EVENT_LABELS: Readonly<Record<WebhookEvent | 'test', string>> = {
  'person.enrolled': 'Person enrolled',
  'course.completed': 'Course completed',
  'certificate.given': 'Certificate given',
  test: 'Test',
};
export const EVENTS = 'Send when';
export const NO_EVENTS = 'Choose one or more.';

const NOT_REACHED = 'This address cannot be reached from the internet';

export const ADD = {
  open: 'Add webhook',
  title: 'Add a webhook',
  label: 'Address',
  placeholder: 'https://example.com/webhooks/lms',
  hint: 'Your other system gives you this address.',
  submit: 'Add',
  busy: 'Adding',
  invalid: 'Enter an address that starts with https:// and has no password in it.',
  notReached: `${NOT_REACHED}.`,
} as const;
export const IDS = {
  label: 'Ids for people',
  own: 'Random, for this webhook alone',
  hint: 'If the address belongs to an outside tool, choose that tool. Each person then has the same id in both.',
  directory: 'This is the system that manages our people',
  warning:
    'It gets the same ids as your directory sync, so it can tell who each person is. Choose this only for the system that manages your people.',
} as const;
export const sameIds = (as: string): string => `Same ids for people as ${as}`;
export const DIRECTORY = 'your directory sync';
export const DIRECTORY_OFF =
  'Nothing is sent: this webhook uses the ids of your directory sync, and no directory sync is in use. Messages wait for three days.';
export const SECRET = {
  title: 'Copy the secret',
  warning: 'This is the only time the secret is shown.',
  hint: 'Your other system needs it to check that a message is from this LMS.',
  label: 'Signing secret',
  copy: 'Copy the secret',
  close: 'Done',
  added: 'Webhook added.',
} as const;
export const CHANGE = {
  open: 'Change',
  title: 'Change what is sent',
  submit: 'Save',
  busy: 'Saving',
  done: 'Saved.',
} as const;
export const RENEW = {
  open: 'New secret',
  title: 'Make a new secret?',
  text: 'Messages are signed with the new secret at once. For 24 hours they are signed with the old one too, so you have time to change your other system.',
  lost: 'Messages are signed with the new secret at once. Put it into your other system.',
  again:
    'The last change is less than 24 hours old. The secret from before it stops working at once.',
  submit: 'Make a new secret',
  busy: 'Making it',
  done: 'The new secret is in use.',
} as const;
export const OLD_SECRET = 'Also signed with the old secret until';
export const TEST = { open: 'Send a test', arrived: 'The test arrived.' } as const;
export const REMOVE = {
  open: 'Remove',
  text: 'Nothing more is sent to this address, also not what still waits. This cannot be undone.',
  confirm: 'Remove webhook',
  done: 'Webhook removed.',
} as const;

const FAILURES: Readonly<Record<WebhookFailure, string>> = {
  NOT_ALLOWED: NOT_REACHED,
  NO_ANSWER: NOT_REACHED,
  REDIRECTED: 'The address sends visitors on to another one',
  REFUSED: 'The other system refused it',
  SECRET_LOST: 'The secret cannot be read',
  TOO_LATE: 'It waited too long',
};

/** The host of an address, for the name of a row: what follows it can be long, or a key. */
export const hostOf = (url: string): string => new URL(url).host;
export const removeTitle = (url: string): string => `Remove ${hostOf(url)}?`;
export const withHost = (what: string, url: string): string => `${what}: ${hostOf(url)}`;

function whyText({ failure, httpStatus }: WebhookDelivery): string {
  const why = failure === null ? '' : FAILURES[failure];
  return why && httpStatus !== null ? `${why} (${httpStatus})` : why;
}

export const LAST = 'Last messages';
export const NOTHING_SENT = 'Nothing was sent yet.';
export const NOT_LOADED = 'The last messages could not be loaded.';

/** How a message stands, in words: "Arrived" or "Did not arrive. It waited too long". */
export function stateText(delivery: WebhookDelivery): string {
  const { state, tries } = delivery;
  const why = whyText(delivery);
  if (state === 'sent') {
    return 'Arrived';
  }
  if (state === 'failed') {
    return why ? `Did not arrive. ${why}` : 'Did not arrive';
  }
  return tries === 0 || !why ? 'Waiting' : `Will be tried again. ${why}`;
}
export const testFailed = (delivery: WebhookDelivery): string =>
  `The test did not arrive. ${whyText(delivery)}.`;

const OWN = {
  full: FULL,
  needs_key: NEEDS_KEY,
  duplicate: 'This address is already in the list. You can make a new secret for it there.',
  moved: 'Someone else changed this webhook, so nothing was saved. The list shows it as it is now.',
  no_tool: 'This outside tool was removed meanwhile. Choose another one or none.',
  no_directory: 'No directory sync is in use any more. Choose other ids.',
  tests: 'You sent a few tests just now. Wait some minutes, then try again.',
} as const;
export type WebhookReason = ChangeReason | keyof typeof OWN;
const REASONS: Readonly<Record<WebhookReason, string>> = { ...CHANGE_REASONS, ...OWN };

/** Why something did not happen, with the reference support can look up. */
export const reasonText = (reason: WebhookReason, requestId: string | null): string =>
  requestId === null ? REASONS[reason] : `${REASONS[reason]} Reference: ${requestId}`;
