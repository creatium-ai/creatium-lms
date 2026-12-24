import { createServer, type Server } from 'node:http';
import { FirstAdminBody, type FirstAdminState, INVITE_PASSWORD_PATHS } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { MOCK_PASSWORD_RULE } from './invite-password.ts';
import { readJson, send } from './people.ts';

/** Keep just the state of this install. Never keep or echo a password. */
export function firstAdminPage() {
  let state: FirstAdminState = 'open';
  const get = (): Answer => ({ status: 200, body: { state } });

  function post(body: unknown): Answer {
    const wanted = FirstAdminBody.safeParse(body);
    if (!wanted.success) {
      const details = wanted.error.issues.map(({ path, message }) => ({
        path: ['body', ...path].join('.'),
        message,
      }));
      return failure('validation_failed', details);
    }
    if (state === 'done') {
      return failure('conflict');
    }
    if (!/\d/.test(wanted.data.password)) {
      return failure('validation_failed', [
        { path: INVITE_PASSWORD_PATHS.password, message: MOCK_PASSWORD_RULE },
      ]);
    }
    state = 'done';
    return get();
  }

  return { get, post };
}

export function firstAdminApi(): Server {
  const page = firstAdminPage();
  return createServer(async (req, res) => {
    res.setHeader('cache-control', 'no-store');
    if (req.url === '/first-admin' && req.method === 'GET') {
      send(res, page.get());
    } else if (req.url === '/first-admin' && req.method === 'POST') {
      send(res, page.post(await readJson(req).catch(() => null)));
    } else {
      send(res, failure('not_found'));
    }
  });
}
