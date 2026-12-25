'use server';

import { CompanySlug, NewLmsBody, RESERVED_COMPANY_SLUGS } from '@open-lms/contracts';
import { z } from 'zod';
import { postNewLms, readMyLms } from '../../_api/my-lms';
import { problemOf, type Problem } from './copy';

export type Created = { ok: true; id: string } | { ok: false; why: Problem };

const UNKNOWN = { ok: false, why: 'unknown' } as const;

/** The person's own LMS at one of these addresses, `null` when they have none there. */
async function ownAt(slugs: readonly string[]): Promise<Created | null> {
  const mine = await readMyLms();
  if (!mine.ok) {
    return UNKNOWN;
  }
  const found = mine.data.items.find((lms) => lms.slug !== null && slugs.includes(lms.slug));
  return found ? { ok: true, id: found.id } : null;
}

async function make(body: NewLmsBody, tried: readonly string[]): Promise<Created> {
  const made = await postNewLms(body);
  if (made.ok) {
    return { ok: true, ...made.data };
  }
  const why = problemOf(made.failure);
  // It may have been made all the same, by this request or by the one before it.
  if (why === 'unknown' || (why === 'taken' && tried.includes(body.slug))) {
    return (await ownAt([body.slug])) ?? { ok: false, why };
  }
  // A page that was read again does not know what it asked for before.
  const theirs = why === 'taken' && (await ownAt([body.slug]))?.ok;
  return { ok: false, why: theirs ? 'yours' : why };
}

/** What to say about something typed that cannot be used. */
function wrongIn(input: unknown, field: PropertyKey | undefined): Problem {
  if (field === 'slug') {
    const typed = z.object({ slug: z.string() }).safeParse(input).data?.slug ?? '';
    return RESERVED_COMPANY_SLUGS.has(typed) ? 'reserved' : 'slug';
  }
  return field === 'name' ? 'name' : 'failed';
}

/**
 * The new LMS is opened by an address of its own afterwards, which a server action cannot do.
 * `tried` holds the address of every earlier press that got no clear answer. An LMS at any of them
 * is looked for first, so nobody ends up with two. If that cannot be read, nothing is made.
 */
export async function createLmsAction(input: unknown, tried: unknown = []): Promise<Created> {
  const body = NewLmsBody.safeParse(input);
  if (!body.success) {
    return { ok: false, why: wrongIn(input, body.error.issues[0]?.path[0]) };
  }
  const before = z.array(CompanySlug).safeParse(tried);
  if (!before.success) {
    return UNKNOWN;
  }
  const found = before.data.length === 0 ? null : await ownAt(before.data);
  return found ?? make(body.data, before.data);
}
