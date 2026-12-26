import { isDeepStrictEqual } from 'node:util';
import { RemindersBody, type Reminders } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import type { Call, Route, State } from './people.ts';

const pattern = /^\/admin\/reminders$/;
const access = 'platform.manage';

const view = ({ mail, reminders }: State): Reminders => ({
  ...(reminders ?? { enabled: false, daysBefore: [7, 1], daysAfter: [1, 7] }),
  problem: mail === 'not_configured' ? 'no_email' : null,
  notSent: 0,
  unsure: 0,
});

function change({ body, state }: Call): Answer {
  const input = RemindersBody.safeParse(body);
  if (!input.success) {
    return failure('validation_failed');
  }
  if (input.data.enabled && state.mail === 'not_configured') {
    return failure('conflict', [{ path: 'problem', message: 'no_email' }]);
  }
  const { was, ...to } = input.data;
  const { enabled, daysBefore, daysAfter } = view(state);
  if (was && !isDeepStrictEqual(was, { enabled, daysBefore, daysAfter })) {
    return failure('conflict', [{ path: 'was', message: 'changed' }]);
  }
  state.reminders = to;
  return { status: 200, body: view(state) };
}

export const REMINDER_ROUTES: Route[] = [
  { method: 'GET', pattern, access, run: ({ state }) => ({ status: 200, body: view(state) }) },
  { method: 'PUT', pattern, access, run: change },
];
