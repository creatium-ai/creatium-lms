// The help routes of the mock API (apps/api/src/routes/support.ts), for an install that has a help
// address. A test turns its email off, or makes it fail, the way it does for invites.
import { randomUUID } from 'node:crypto';
import { SupportRequestBody, type SupportRequest } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import type { Call, Route, State } from './people.ts';

export const HELP_ADDRESS = 'help@example.com';

const access = 'platform.manage';
const DAY_MS = 24 * 60 * 60 * 1000;

const asked = (subject: string, daysAgo: number): SupportRequest => ({
  id: randomUUID(),
  subject,
  createdAt: new Date(Date.now() - daysAgo * DAY_MS).toISOString(),
  sent: true,
});

const requestsOf = (state: State): SupportRequest[] =>
  (state.support ??= [
    asked('Add our logo to certificates', 7),
    asked('Import people from a file', 16),
  ]);

const paid = {
  price: '$10 a month',
  includes: ['Help setting up', 'Help moving your courses', 'Calls with our team'],
};

function read({ state }: Call): Answer {
  const writeTo = state.mail === 'not_configured' ? { writeTo: HELP_ADDRESS } : {};
  return { status: 200, body: { ...writeTo, paid, requests: requestsOf(state) } };
}

function ask({ state, body }: Call): Answer {
  const input = SupportRequestBody.safeParse(body);
  if (!input.success) {
    return failure('validation_failed');
  }
  if (state.mail === 'not_configured') {
    return failure('conflict');
  }
  const sent = state.mail === 'sent';
  const request = { ...asked(input.data.subject, 0), sent };
  state.support = [request, ...requestsOf(state)];
  return { status: 201, body: { request, ...(sent ? {} : { writeTo: HELP_ADDRESS }) } };
}

export const SUPPORT_ROUTES: Route[] = [
  { method: 'GET', pattern: /^\/admin\/support$/, access, run: read },
  { method: 'POST', pattern: /^\/admin\/support\/requests$/, access, run: ask },
];
