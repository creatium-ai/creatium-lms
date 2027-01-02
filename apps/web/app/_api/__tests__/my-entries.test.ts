import { describe, expect, it, vi } from 'vitest';
import { ATTEMPT_ID } from '../../../test/learning';
import type { ApiCallContext } from '../call';
import { addMyEntry, changeMyEntry, readMyEntries, removeMyEntry } from '../my-entries';

const ID = '6e6e6e6e-0000-4000-8000-000000000001';
const FIELD = '6e6e6e6e-0000-4000-8000-000000000002';
const GROUP = '6e6e6e6e-0000-4000-8000-000000000003';
const DAY = '2026-12-14T09:00:00.000Z';
const PATH = `http://api.test/me/attempts/${ATTEMPT_ID}/entries`;
const AT = { attemptId: ATTEMPT_ID, entryId: ID };
const answers = { [FIELD]: 'Lavender' };

function api() {
  const send = vi.fn<typeof fetch>(async () =>
    Response.json({ items: [], nextCursor: null, counted: 0 }),
  );
  const context: ApiCallContext = { token: 'abc', baseUrl: 'http://api.test', fetch: send };
  return { send, context };
}

describe('the entries of a learner', () => {
  it('are read, added, changed and removed at their own address', async () => {
    const { send, context } = api();
    const asked = new URLSearchParams({ search: 'lav', other: 'left out' });
    expect(await readMyEntries(ATTEMPT_ID, asked, context)).toMatchObject({ ok: true });
    await readMyEntries(ATTEMPT_ID, new URLSearchParams({ group: GROUP }), context);
    await addMyEntry(ATTEMPT_ID, { id: ID, answers }, context);
    await changeMyEntry(AT, { was: DAY, answers }, context);
    await removeMyEntry(AT, context);
    expect(send.mock.calls.map(([url, init]) => [init?.method, String(url)])).toEqual([
      ['GET', `${PATH}?search=lav`],
      ['GET', `${PATH}?group=${GROUP}`],
      ['POST', PATH],
      ['PUT', `${PATH}/${ID}`],
      ['DELETE', `${PATH}/${ID}`],
    ]);
    expect(send.mock.calls[2]?.[1]?.body).toBe(JSON.stringify({ id: ID, answers }));
  });

  it('are never sent with what is no id, or no entry', async () => {
    const { send, context } = api();
    const missing = { ok: false, failure: { code: 'not_found' } };
    const wrong = { ok: false, failure: { code: 'validation_failed' } };
    expect(await readMyEntries('../me', new URLSearchParams(), context)).toMatchObject(missing);
    const noGroup = new URLSearchParams({ group: 'north' });
    expect(await readMyEntries(ATTEMPT_ID, noGroup, context)).toMatchObject(wrong);
    expect(await addMyEntry('nope', { id: ID, answers }, context)).toMatchObject(missing);
    expect(await removeMyEntry({ ...AT, entryId: '..' }, context)).toMatchObject(missing);
    expect(await addMyEntry(ATTEMPT_ID, { answers }, context)).toMatchObject(wrong);
    expect(await changeMyEntry(AT, { answers }, context)).toMatchObject(wrong);
    expect(send).not.toHaveBeenCalled();
  });
});
