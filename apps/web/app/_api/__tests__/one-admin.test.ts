// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { aListedPerson, aPerson, held } from '../../../test/people';
import { fetchPeople, fetchPerson, removeReviewedAdmin, setPersonRole } from '../people';
import { asShown, withOneAdmin } from '../one-admin';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));

const PERSON = aPerson();
const answering = (...statuses: number[]) => {
  const left = [...statuses];
  return vi.fn(async (_url: string, _init: RequestInit) => {
    const status = left.shift() ?? 200;
    const error = { code: 'conflict', message: 'x', requestId: 'r' };
    return new Response(JSON.stringify(status === 200 ? PERSON : { error }), { status });
  });
};
const session = (send: unknown) => ({
  token: 'token-abc',
  baseUrl: 'http://api.test',
  fetch: send as typeof fetch,
});
const calls = (send: ReturnType<typeof answering>): string[] =>
  send.mock.calls.map(([url, init]) => `${init.method} ${url.split('/roles/')[1]}`);

describe('the two admin roles, shown as one', () => {
  it.each([
    ['it_admin', 'admin'],
    ['admin', 'admin'],
    ['manager', 'manager'],
    ['a-role-from-a-newer-api', 'a-role-from-a-newer-api'],
  ])('shows %s as %s', (role, shown) => {
    expect(asShown(role)).toBe(shown);
  });

  it('keeps where a single admin role came from', () => {
    const { roles } = withOneAdmin(aPerson({ roles: [held('it_admin', 'bootstrap')] }));
    expect(roles).toEqual([held('admin', 'bootstrap')]);
  });

  it('puts the sources of both together, each once, and leaves the other roles alone', () => {
    const roles = [
      held('admin', 'manual'),
      held('author'),
      held('it_admin', 'bootstrap', 'manual'),
    ];
    expect(withOneAdmin(aPerson({ roles })).roles).toEqual([
      held('admin', 'bootstrap', 'manual'),
      held('author'),
    ]);
  });

  it('changes nothing for a person who is no admin', () => {
    const person = aPerson({ roles: [held('author'), held('manager')] });
    expect(withOneAdmin(person)).toEqual(person);
  });
});

describe('the people API, for pages that show one admin role', () => {
  const founder = { roles: [held('it_admin', 'bootstrap')] };

  it('reads one person that way', async () => {
    const send = vi.fn(async () => Response.json(aPerson(founder)));
    expect(await fetchPerson(PERSON.id, session(send))).toMatchObject({
      data: { roles: [held('admin', 'bootstrap')] },
    });
  });

  it('reads a page of people that way', async () => {
    const page = { items: [aListedPerson(founder)], nextCursor: null };
    const send = vi.fn(async () => Response.json(page));
    expect(await fetchPeople('limit=50', session(send))).toMatchObject({
      data: { items: [{ roles: [held('admin', 'bootstrap')] }] },
    });
  });

  it('gives the admin role, never the one of the first setup', async () => {
    const send = answering(200);
    await setPersonRole(PERSON.id, 'admin', true, session(send));
    expect(calls(send)).toEqual(['PUT admin']);
  });

  it('takes both away, so nobody stays an admin through the other', async () => {
    const send = answering(200, 200);
    expect(await setPersonRole(PERSON.id, 'admin', false, session(send))).toMatchObject({
      ok: true,
    });
    expect(calls(send)).toEqual(['DELETE it_admin', 'DELETE admin']);
  });

  it('stops at the first that is refused', async () => {
    const send = answering(409);
    expect(await setPersonRole(PERSON.id, 'admin', false, session(send))).toMatchObject({
      ok: false,
      kind: 'conflict',
    });
    expect(calls(send)).toEqual(['DELETE it_admin']);
  });

  it.each([200, 409, 404])(
    'sends one reviewed Admin request when the API answers %s',
    async (status) => {
      const review = { admin: '11111111-1111-4111-8111-111111111111', itAdmin: null };
      const code = status === 404 ? 'not_found' : 'conflict';
      const body =
        status === 200 ? PERSON : { error: { code, message: 'Refused', requestId: 'r' } };
      const send = vi.fn(async (_url: string, _init: RequestInit) =>
        Response.json(body, { status }),
      );
      await removeReviewedAdmin(PERSON.id, review, session(send));
      expect(calls(send)).toEqual(['POST remove-admin']);
      expect(send.mock.calls.at(0)?.[1].body).toBe(JSON.stringify({ adminGrantReview: review }));
    },
  );

  it('keeps the reviewed individual grant when showing one Admin role', () => {
    const manualGrant = '11111111-1111-4111-8111-111111111111';
    const author = { ...held('author'), manualGrant };
    const person = aPerson({ roles: [held('it_admin'), author] });
    expect(withOneAdmin(person).roles).toEqual([held('admin'), author]);
  });

  it('takes any other role away with one call', async () => {
    const send = answering(200);
    const grant = '11111111-1111-4111-8111-111111111111';
    await setPersonRole(PERSON.id, 'author', false, session(send), grant);
    expect(calls(send)).toEqual(['DELETE author?grant=' + grant]);
  });
});
