import 'server-only';
import { FirstAdminResponse, type FirstAdminBody, type FirstAdminState } from '@open-lms/contracts';
import { z } from 'zod';
import { apiBaseUrl } from '../_auth/session';

/** Fields the API refused, by name. `password` comes with its own line when the rules gave one. */
export type RefusedFields = Partial<Record<keyof FirstAdminBody, string>>;

export type FirstAdminAnswer =
  | { kind: 'created' }
  | { kind: 'refused'; fields: RefusedFields }
  /** Someone has the account by now, or the page closed meanwhile. */
  | { kind: 'too_late' }
  /** This install wants the code of the link it printed. */
  | { kind: 'no_code' }
  | { kind: 'wait' }
  /** No clear answer came. The account may or may not be there. */
  | { kind: 'unavailable' };

export interface FirstAdminContext {
  baseUrl: string | null;
  fetch?: typeof fetch;
}

const PATH = '/first-admin';
const STATE_TIMEOUT_MS = 3000;
// The sign-in server is asked several things in turn.
const CREATE_TIMEOUT_MS = 20_000;
const KEEP_MS = 60_000;
const UNAVAILABLE = { kind: 'unavailable' } as const;
const FIELDS = ['firstName', 'lastName', 'email', 'password'] as const;

const Refusal = z.object({
  error: z.object({
    code: z.string(),
    details: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  }),
});

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/** `null` when the API gave no clear answer, or has no such page. */
export async function fetchFirstAdminState(
  context: FirstAdminContext = { baseUrl: apiBaseUrl() },
): Promise<FirstAdminState | null> {
  const { baseUrl, fetch: send = fetch } = context;
  if (baseUrl === null) {
    return null;
  }
  try {
    const response = await send(`${baseUrl}${PATH}`, {
      headers: { accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(STATE_TIMEOUT_MS),
    });
    const read = FirstAdminResponse.safeParse(await readJson(response));
    return response.ok && read.success ? read.data.state : null;
  } catch {
    return null;
  }
}

let quietUntil = 0;

/**
 * What a signed-out visitor meets: only `open` and `closed` stand in for sign-in. Every other
 * answer means sign-in as usual, for good once someone has the account and for a minute when the
 * API has no such page or does not answer, so a visit is not a question to the API each time.
 */
export async function firstAdminState(): Promise<FirstAdminState> {
  if (Date.now() < quietUntil) {
    return 'done';
  }
  const state = await fetchFirstAdminState();
  if (state === 'open' || state === 'closed') {
    return state;
  }
  quietUntil = state === 'done' ? Infinity : Date.now() + KEEP_MS;
  return 'done';
}

/** For tests: the next question goes to the API again. */
export function forgetFirstAdmin(): void {
  quietUntil = 0;
}

function answerOf(json: unknown): FirstAdminAnswer {
  const refusal = Refusal.safeParse(json);
  const { code, details = [] } = refusal.success ? refusal.data.error : { code: '' };
  switch (code) {
    case 'validation_failed': {
      const named = FIELDS.flatMap((field) => {
        const found = details.find(({ path }) => path === `body.${field}`);
        return found ? [[field, found.message] as const] : [];
      });
      return { kind: 'refused', fields: Object.fromEntries(named) };
    }
    case 'conflict':
      return { kind: 'too_late' };
    case 'forbidden':
      return { kind: 'no_code' };
    case 'too_many_requests':
      return { kind: 'wait' };
    default:
      return UNAVAILABLE;
  }
}

/** Creates the first admin's account. Neither the password nor the address is ever logged. */
export async function createFirstAdmin(
  wanted: FirstAdminBody,
  context: FirstAdminContext = { baseUrl: apiBaseUrl() },
): Promise<FirstAdminAnswer> {
  const { baseUrl, fetch: send = fetch } = context;
  if (baseUrl === null) {
    console.error('API_BASE_URL is not set, so the web app cannot reach the API.');
    return UNAVAILABLE;
  }
  try {
    const response = await send(`${baseUrl}${PATH}`, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify(wanted),
      cache: 'no-store',
      signal: AbortSignal.timeout(CREATE_TIMEOUT_MS),
    });
    if (response.ok) {
      return { kind: 'created' };
    }
    const answer = answerOf(await readJson(response));
    if (answer.kind === 'unavailable') {
      console.error(`API answered ${response.status} to the first admin's account.`);
    }
    return answer;
  } catch {
    return UNAVAILABLE;
  }
}
