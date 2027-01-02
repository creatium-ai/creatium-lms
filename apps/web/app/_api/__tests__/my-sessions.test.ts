import { describe, expect, it, vi } from 'vitest';
import { ATTEMPT_ID } from '../../../test/learning';
import type { ApiCallContext } from '../call';
import {
  chooseMySession,
  joinMySession,
  readMySessions,
  readSessionCalendar,
} from '../my-sessions';

const PATH = `http://api.test/me/attempts/${ATTEMPT_ID}/sessions`;
const DATE = '6e6e6e6e-0000-4000-8000-000000000001';

function api() {
  const send = vi.fn<typeof fetch>(async () => Response.json({ dates: [], canChoose: true }));
  const context: ApiCallContext = { token: 'abc', baseUrl: 'http://api.test', fetch: send };
  return { send, context };
}

describe('the classroom sessions of a learner', () => {
  it('are read and chosen at their own address', async () => {
    const { send, context } = api();
    expect(await readMySessions(ATTEMPT_ID, context)).toMatchObject({ ok: true });
    await chooseMySession(ATTEMPT_ID, { dateId: DATE }, context);
    expect(send.mock.calls.map(([url, init]) => [init?.method, url])).toEqual([
      ['GET', PATH],
      ['PUT', PATH],
    ]);
    expect(send.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ dateId: DATE, waitlist: false }));
  });

  it('have a calendar file of one date', async () => {
    const { send, context } = api();
    const date = { attemptId: ATTEMPT_ID, dateId: DATE };
    expect(await readSessionCalendar(date, context)).toMatchObject({ ok: true });
    expect(send.mock.calls[0]?.[0]).toBe(`${PATH}/${DATE}/calendar`);
    const other = await readSessionCalendar({ ...date, dateId: '../x' }, context);
    expect(other).toMatchObject({ failure: { code: 'not_found' } });
    expect(send).toHaveBeenCalledOnce();
  });

  it('open the meeting room only at an https address', async () => {
    const { send, context } = api();
    const date = { attemptId: ATTEMPT_ID, dateId: DATE };
    const answers = (url: string) => send.mockResolvedValueOnce(Response.json({ url }));
    answers('https://meet.example.test/join');
    expect(await joinMySession(date, context)).toMatchObject({ ok: true });
    expect(send.mock.calls[0]?.[0]).toBe(`${PATH}/${DATE}/join`);
    answers('javascript:alert(1)');
    expect(await joinMySession(date, context)).toMatchObject({ ok: false });
    expect(await joinMySession({ ...date, dateId: '../x' }, context)).toMatchObject({
      failure: { code: 'not_found' },
    });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('are never asked for with what is no id', async () => {
    const { send, context } = api();
    const missing = { ok: false, failure: { code: 'not_found' } };
    expect(await readMySessions('../me', context)).toMatchObject(missing);
    expect(await chooseMySession('nope', { dateId: null }, context)).toMatchObject(missing);
    expect(await chooseMySession(ATTEMPT_ID, { dateId: '../x' }, context)).toMatchObject({
      failure: { code: 'validation_failed' },
    });
    expect(send).not.toHaveBeenCalled();
  });
});
