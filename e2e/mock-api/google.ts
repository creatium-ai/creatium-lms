// "Continue with Google": the API's own answers, and an invented Google to choose a person at.
// No journey ever goes to the real one.
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  GoogleCompanyBody,
  GoogleSignInBody,
  type GoogleSignInResponse,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { readJson, send } from './people.ts';

/** A sign-in server that emails codes, takes a sign-in pass and has no Google button of its own. */
export const GOOGLE_REALM = '/realms/no-google';
const SIGN_IN_PAGE = `${GOOGLE_REALM}/protocol/openid-connect/auth`;
const API = '/google-sign-in';
const CHOOSE = '/invented-google';

// In the shape of a real pass and a real ticket, and good for nothing.
const signInPass = ['bW9jaw', '1900000000', 'A'.repeat(22), 'B'.repeat(43)].join('.');
const ticket = `bW9jaw.${'C'.repeat(43)}`;

/** Who can be chosen, and what the API makes of each. The label is all a journey needs. */
const PEOPLE: Readonly<Record<string, GoogleSignInResponse>> = {
  known: { kind: 'sign_in', email: 'lea@example.org', signInPass },
  new: { kind: 'company', email: 'noa@example.org', ticket },
  stranger: { kind: 'no_account' },
  company: { kind: 'refused' },
  elsewhere: { kind: 'use_email' },
  other: { kind: 'other_email' },
};

export const isGooglePath = (path: string): boolean =>
  [API, `${API}/company`, CHOOSE, SIGN_IN_PAGE].includes(path);

const html = (res: ServerResponse, body: string, headers: Record<string, string> = {}): void => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...headers });
  res.end(`<!doctype html><html lang="en"><link rel="icon" href="data:,">${body}</html>`);
};

function choose(res: ServerResponse, url: URL): void {
  const back = new URL(url.searchParams.get('redirect_uri') ?? 'http://localhost/');
  // Only ever back to this machine.
  if (back.hostname !== 'localhost') {
    send(res, failure('validation_failed'));
    return;
  }
  const link = (label: string, query: Record<string, string>): string => {
    const state = url.searchParams.get('state') ?? '';
    const to = `${back.origin}${back.pathname}?${new URLSearchParams({ state, ...query })}`;
    return `<li><a href="${to.replaceAll('&', '&amp;')}">${label}</a></li>`;
  };
  const people = Object.keys(PEOPLE).map((who) => link(who, { code: who }));
  const cancel = link('Cancel', { error: 'access_denied' });
  html(
    res,
    `<title>Invented Google</title><h1>Invented Google</h1><ul>${people.join('')}${cancel}</ul>`,
  );
}

function signIn(body: unknown): Answer {
  const read = GoogleSignInBody.safeParse(body);
  const person = read.success ? PEOPLE[read.data.code] : undefined;
  return person ? { status: 200, body: person } : failure('validation_failed');
}

function makeCompany(body: unknown): Answer {
  const read = GoogleCompanyBody.safeParse(body);
  if (!read.success || read.data.ticket !== ticket) {
    return failure('validation_failed', [{ path: 'body.ticket', message: 'old' }]);
  }
  return { status: 200, body: { kind: 'sign_in', email: 'noa@example.org', signInPass } };
}

const SIGN_IN = `<title>Sign in</title><form id="lms-email-code">
  <input name="username"><button name="usePassword">Use your password</button></form>`;

export async function answerGoogle(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  if (url.pathname === SIGN_IN_PAGE) {
    html(res, SIGN_IN, { 'X-LMS-Sign-In-Pass': '1', 'X-LMS-Use-Password': '1' });
  } else if (url.pathname === CHOOSE) {
    choose(res, url);
  } else if (req.method === 'GET') {
    const authorizeUrl = `http://${req.headers.host ?? ''}${CHOOSE}`;
    send(res, { status: 200, body: { clientId: 'invented', authorizeUrl } });
  } else {
    const body = await readJson(req).catch(() => null);
    send(res, url.pathname === API ? signIn(body) : makeCompany(body));
  }
}
