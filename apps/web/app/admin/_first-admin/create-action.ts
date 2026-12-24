'use server';

import { FirstAdminBody } from '@open-lms/contracts';
import { createFirstAdmin, type FirstAdminAnswer } from '../../_api/first-admin';

// A server action, so Next.js checks that a call comes from this site before it runs, and the
// password travels in the body of a POST. What a browser sends is read again as untrusted input.
export async function createFirstAdminAction(typed: unknown): Promise<FirstAdminAnswer> {
  const wanted = FirstAdminBody.safeParse(typed);
  if (!wanted.success) {
    const fields = wanted.error.issues.map(({ path, message }) => [String(path[0]), message]);
    return { kind: 'refused', fields: Object.fromEntries(fields) };
  }
  const answer = await createFirstAdmin(wanted.data);
  if (answer.kind === 'created') {
    console.info('The first admin account was created.');
  }
  return answer;
}
