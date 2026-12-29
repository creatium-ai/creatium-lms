// How the signed-in person signs in, for Settings. Each token keeps its own.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { MyPasswordBody, type MySignIn } from '@open-lms/contracts';
import { failure } from './answers.ts';
import { readJson, send, tokenOf } from './people.ts';

/** A password that is saved, and the last thing the sign-in server does for that person. */
export const LAST_PASSWORD = 'saved and then gone';

const kept = new Map<string, MySignIn>();
const gone = new Set<string>();

/** Who signs in with Google as well. */
const WITH_GOOGLE = /learner|unit-manager/;

/** The first admin has no password yet; "admin" has two-step sign-in on. */
function signInOf(token: string): MySignIn {
  const on = token.startsWith('admin');
  return (
    kept.get(token) ?? {
      password: { set: !token.startsWith('new-admin'), canChange: true },
      twoStep: { on, canTurnOn: !on, canTurnOff: on },
      ...(WITH_GOOGLE.test(token) ? { google: { since: '2026-01-05T10:00:00.000Z' } } : {}),
      fresh: true,
    }
  );
}

export async function answerMySignIn(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const token = tokenOf(req);
  const now = signInOf(token);
  if (gone.has(token)) {
    return send(res, failure('auth_unavailable'));
  }
  if (req.method === 'PUT' && url.pathname === '/me/password') {
    const body = MyPasswordBody.safeParse(await readJson(req).catch(() => null));
    if (!body.success) {
      return send(res, failure('validation_failed', [{ path: 'body.password', message: 'mock' }]));
    }
    kept.set(token, { ...now, password: { ...now.password, set: true } });
    if (body.data.password === LAST_PASSWORD) {
      gone.add(token);
    }
  } else if (req.method === 'DELETE' && url.pathname === '/me/two-step') {
    kept.set(token, { ...now, twoStep: { on: false, canTurnOn: true, canTurnOff: false } });
  } else if (req.method === 'DELETE' && url.pathname === '/me/google') {
    kept.set(token, { ...now, google: undefined });
  }
  send(res, { status: 200, body: signInOf(token) });
}
