'use server';

import { NewLmsBody } from '@open-lms/contracts';
import { postNewLms } from '../../_api/my-lms';
import { problemOf, type Problem } from './copy';

export type Created = { ok: true; id: string } | { ok: false; why: Problem };

/** The new LMS is opened by an address of its own afterwards, which a server action cannot do. */
export async function createLmsAction(input: unknown): Promise<Created> {
  const body = NewLmsBody.safeParse(input);
  if (!body.success) {
    const [field] = body.error.issues[0]?.path ?? [];
    return { ok: false, why: field === 'name' || field === 'slug' ? field : 'failed' };
  }
  const made = await postNewLms(body.data);
  return made.ok ? { ok: true, ...made.data } : { ok: false, why: problemOf(made.failure) };
}
