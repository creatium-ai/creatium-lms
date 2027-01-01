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
  'Nothing is sent: the key of this server was changed, and the secret cannot be read any more. Remove this webhook and add it again.';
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

export const ADD = {
  open: 'Add webhook',
  title: 'Add a webhook',
  label: 'Address',
  placeholder: 'https://example.com/webhooks/lms',
  hint: 'Your other system gives you this address.',
  submit: 'Add',
  busy: 'Adding',
  invalid: 'Enter an address that starts with https:// and has no password in it.',
  inside: 'This address is inside a private network. Use one that is on the internet.',
} as const;
export const TOOL = {
  label: 'Outside tool',
  none: 'None',
  hint: 'Choose the tool this address belongs to. Each person then has the same id in both.',
} as const;
export const sameIds = (tool: string): string => `Same ids for people as ${tool}`;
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
export const TEST = { open: 'Send a test', arrived: 'The test arrived.' } as const;
export const REMOVE = {
  open: 'Remove',
  text: 'Nothing more is sent to this address, also not what still waits. This cannot be undone.',
  confirm: 'Remove webhook',
  done: 'Webhook removed.',
} as const;

const FAILURES: Readonly<Record<WebhookFailure, string>> = {
  NOT_ALLOWED: 'The address leads inside a private network',
  NO_ANSWER: 'No answer',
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

/** How a message stands, in words: "Arrived" or "Not sent. No answer". */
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
  duplicate:
    'This address is already in the list. To get a new secret, remove it and add it again.',
  moved: 'Someone else changed this webhook, so nothing was saved. The list shows it as it is now.',
  no_tool: 'This outside tool was removed meanwhile. Choose another one or none.',
  tests: 'You sent a few tests just now. Wait some minutes, then try again.',
} as const;
export type WebhookReason = ChangeReason | keyof typeof OWN;
const REASONS: Readonly<Record<WebhookReason, string>> = { ...CHANGE_REASONS, ...OWN };

/** Why something did not happen, with the reference support can look up. */
export const reasonText = (reason: WebhookReason, requestId: string | null): string =>
  requestId === null ? REASONS[reason] : `${REASONS[reason]} Reference: ${requestId}`;
