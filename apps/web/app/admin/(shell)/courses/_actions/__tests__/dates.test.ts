import { beforeEach, describe, expect, it, vi } from 'vitest';
import { changeEnrolment } from '../../../../../_api/courses';
import { setBulkDue, setDates } from '../dates';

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

describe('saving individual due dates together', () => {
  const person = { userId: USER, dueWas: { kind: 'none' } };
  const save = (people: unknown[]) => setBulkDue({ courseId: COURSE, ...due(AHEAD), people });

  it('rejects a missing prior date, repeats and oversized lists before making any change', async () => {
    vi.mocked(changeEnrolment).mockClear();
    expect(await save([person, { userId: COURSE }])).toEqual([]);
    expect(await save([person, person])).toEqual([]);
    const many = Array.from({ length: 51 }, (_, i) => ({
      ...person,
      userId: USER.slice(0, -2) + String(i).padStart(2, '0'),
    }));
    expect(await save(many)).toEqual([]);
    expect(changeEnrolment).not.toHaveBeenCalled();
  });

  it('keeps other answers when one request fails and another date is after access ends', async () => {
    const second = { ...person, userId: COURSE };
    const third = { ...person, userId: '33333333-3333-4333-8333-333333333303' };
    vi.mocked(changeEnrolment)
      .mockRejectedValueOnce(new Error())
      .mockResolvedValueOnce({
        ok: false,
        kind: 'invalid',
        paths: ['body.due.at'],
      });
    expect(await save([person, second, third])).toEqual([
      { userId: USER, result: { kind: 'unreachable' } },
      { userId: second.userId, result: { kind: 'after_end' } },
      { userId: third.userId, result: { kind: 'done' } },
    ]);
  });
});
