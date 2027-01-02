import { beforeEach, describe, expect, it, vi } from 'vitest';
import { changeEnrolment } from '../../../../../_api/courses';
import { setDates } from '../dates';

vi.mock('server-only', () => ({}));
vi.mock('../../../../../_api/courses', () => ({ changeEnrolment: vi.fn() }));

const COURSE = '11111111-1111-4111-8111-111111111101';
const USER = '22222222-2222-4222-8222-222222222201';
const AHEAD = '2999-01-14T23:59:59.000Z';
const PAST = '2020-01-14T23:59:59.000Z';
const ask = (body: unknown) => setDates(COURSE, USER, body);
const refused = (paths: string[]) =>
  vi.mocked(changeEnrolment).mockResolvedValue({ ok: false, kind: 'invalid', paths });
const due = (at: string) => ({ due: { kind: 'fixed', at } });
const end = (endsAt: string | null) => ({ endsAt, endsAtWas: null });

beforeEach(() => {
  vi.mocked(changeEnrolment).mockResolvedValue({ ok: true, data: {} as never });
});

describe('saving the dates of one person', () => {
  it('sends what was asked and nothing else', async () => {
    expect(await ask(end(AHEAD))).toEqual({ kind: 'done' });
    expect(changeEnrolment).toHaveBeenLastCalledWith(COURSE, USER, end(AHEAD));
  });

  it('sends nothing that is not a change', async () => {
    vi.mocked(changeEnrolment).mockClear();
    expect((await ask({ endsAt: AHEAD })).kind).toBe('failed');
    expect(changeEnrolment).not.toHaveBeenCalled();
  });

  it.each([
    ['body.due.at', due(AHEAD), 'after_end'],
    ['body.due.at', due(PAST), 'past'],
    ['body.endsAt', end(AHEAD), 'before_due'],
    ['body.endsAt', end(PAST), 'end_past'],
  ])('reads a refusal at %s of %o as %s', async (path, body, kind) => {
    refused([path]);
    expect(await ask(body)).toEqual({ kind });
  });

  it('says the end was changed meanwhile when a new one is refused as things stand', async () => {
    vi.mocked(changeEnrolment).mockResolvedValue({ ok: false, kind: 'conflict' });
    expect(await ask(end(null))).toEqual({ kind: 'moved' });
    expect(await ask(due(AHEAD))).toEqual({ kind: 'conflict' });
  });
});
