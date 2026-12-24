import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import {
  CompanyAddressSuggestion,
  CompanySignUpBody,
  ConfirmCompanySignUpBody,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { readJson } from './people.ts';

const START = '/company-sign-up';
const pending = new Set<string>();
const nextSlug = (slug: string) => (slug === 'river-mill' ? 'river-mill-2' : slug);

export const isSignUpPath = (path: string) =>
  [START, START + '/address', START + '/confirm'].includes(path);

function begin(body: unknown): Answer {
  const read = CompanySignUpBody.safeParse(body);
  if (!read.success) {
    return failure('validation_failed');
  }
  const { slug } = read.data;
  if (nextSlug(slug) !== slug) {
    return failure('conflict', [{ path: 'body.slug', message: nextSlug(slug) }]);
  }
  const id = randomUUID();
  pending.add(id);
  return { status: 200, body: { id } };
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
    return { status: 200, body: { enabled: true } };
  }
  const body = await readJson(req).catch(() => null);
  if (url.pathname === START) {
    return begin(body);
  }
  const read = ConfirmCompanySignUpBody.safeParse(body);
  if (!read.success || read.data.code !== '015237' || !pending.delete(read.data.id)) {
    return failure('validation_failed', [{ path: 'body.code', message: 'invalid' }]);
  }
  return { status: 200, body: { ok: true } };
}
