'use server';

import { CompanySlug, NewLmsBody } from '@open-lms/contracts';
import { postNewLms, readMyLms } from '../../_api/my-lms';
import { problemOf, type Problem } from './copy';

export type Created = { ok: true; id: string } | { ok: false; why: Problem };

const UNKNOWN = { ok: false, why: 'unknown' } as const;

/** The person's own LMS at an address, `null` when they have none there. */
async function ownAt(slug: string): Promise<Created | null> {
  const mine = await readMyLms();
  if (!mine.ok) {
    return UNKNOWN;
  }
  const found = mine.data.items.find((lms) => lms.slug === slug);
  return found ? { ok: true, id: found.id } : null;
}

async function make(body: NewLmsBody, tried: string | undefined): Promise<Created> {
  const made = await postNewLms(body);
  if (made.ok) {
    return { ok: true, ...made.data };
  }
  const why = problemOf(made.failure);
  // It may have been made all the same, by this request or by the one before it.
  const maybe = why === 'unknown' || (why === 'taken' && body.slug === tried);
  return (maybe && (await ownAt(body.slug))) || { ok: false, why };
}

/**
 * The new LMS is opened by an address of its own afterwards, which a server action cannot do.
 * `tried` is the address of an earlier press that got no clear answer. That LMS is looked for
 * first, so nobody ends up with two.
 */
export async function createLmsAction(input: unknown, tried?: unknown): Promise<Created> {
  const body = NewLmsBody.safeParse(input);
  if (!body.success) {
    const [field] = body.error.issues[0]?.path ?? [];
    return { ok: false, why: field === 'name' || field === 'slug' ? field : 'failed' };
  }
  const before = CompanySlug.safeParse(tried).data;
  const found = before === undefined ? null : await ownAt(before);
  return found ?? make(body.data, before);
}
