import { CourseEmailsBody, type CourseEmails } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import type { Call, Route, State } from './people.ts';

const pattern = /^\/admin\/course-emails$/;
const access = 'platform.manage';

const view = ({ mail, courseEmails }: State): CourseEmails => ({
  enabled: false,
  ...courseEmails,
  problem: mail === 'not_configured' ? 'no_email' : null,
  notSent: 0,
  unsure: 0,
});

function change({ body, state }: Call): Answer {
  const input = CourseEmailsBody.safeParse(body);
  if (!input.success) {
    return failure('validation_failed');
  }
  if (input.data.enabled && state.mail === 'not_configured') {
    return failure('conflict', [{ path: 'problem', message: 'no_email' }]);
  }
  state.courseEmails = input.data;
  return { status: 200, body: view(state) };
}

export const COURSE_EMAIL_ROUTES: Route[] = [
  { method: 'GET', pattern, access, run: ({ state }) => ({ status: 200, body: view(state) }) },
  { method: 'PUT', pattern, access, run: change },
];
