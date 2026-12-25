import { randomBytes, randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import {
  CheckCompanySignUpBody,
  CompanyAddressSuggestion,
  CompanySignUpBody,
  ConfirmCompanySignUpBody,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { readJson } from './people.ts';

const START = '/company-sign-up';
const CODE = '015237';
/** Someone who has an account already. */
const EXISTING = 'has-account@example.org';
/** Each pending id, with its code or the proof that took the code's place. */
const pending = new Map<string, string>();
const existing = new Set<string>();
const nextSlug = (slug: string) => (slug === 'river-mill' ? 'river-mill-2' : slug);

export const isSignUpPath = (path: string) =>
  [START, START + '/address', START + '/check', START + '/confirm'].includes(path);

function begin(body: unknown): Answer {
  const read = CompanySignUpBody.safeParse(body);
  if (!read.success) {
    return failure('validation_failed');
  }
  const { slug, email } = read.data;
  if (nextSlug(slug) !== slug) {
    return failure('conflict', [{ path: 'body.slug', message: nextSlug(slug) }]);
  }
  const id = randomUUID();
  pending.set(id, CODE);
  if (email === EXISTING) {
    existing.add(id);
  }
  return { status: 200, body: { id } };
}

const wrongCode = () => failure('validation_failed', [{ path: 'body.code', message: 'invalid' }]);

function check(body: unknown): Answer {
  const read = CheckCompanySignUpBody.safeParse(body);
  if (!read.success || pending.get(read.data.id) !== read.data.code) {
    return wrongCode();
  }
  if (existing.delete(read.data.id)) {
    pending.delete(read.data.id);
    return { status: 200, body: { existing: true } };
  }
  const proof = randomBytes(32).toString('base64url');
  pending.set(read.data.id, proof);
  return { status: 200, body: { proof } };
}

function confirm(body: unknown): Answer {
  const read = ConfirmCompanySignUpBody.safeParse(body);
  if (!read.success || pending.get(read.data.id) !== (read.data.proof ?? read.data.code)) {
    return wrongCode();
  }
  pending.delete(read.data.id);
  return { status: 200, body: { ok: true } };
}

/** Only the pending ids are kept. The code stands in for one read from a mailbox. */
export async function answerSignUp(req: IncomingMessage, url: URL): Promise<Answer> {
  if (url.pathname === START + '/address') {
    const read = CompanyAddressSuggestion.safeParse({ slug: url.searchParams.get('slug') });
    return read.success
      ? { status: 200, body: { slug: nextSlug(read.data.slug) } }
      : failure('validation_failed');
  }
  if (req.method === 'GET') {
    return { status: 200, body: { enabled: true, passwordRequired: false } };
  }
  const body = await readJson(req).catch(() => null);
  if (url.pathname === START) {
    return begin(body);
  }
  return url.pathname === START + '/check' ? check(body) : confirm(body);
}
