import { describe, expect, it, vi } from 'vitest';
import {
  CreateNotificationBody as body,
  NotificationPeople,
  NotificationPeopleQuery,
} from '../notifications.js';

const valid = {
  title: ' News ',
  message: 'First line\nSecond line',
  audience: { kind: 'everyone' },
};
const id = '81434586-7b07-411d-abc1-f4a3c3770000';
it('keeps the email for each person in the admin picker', () => {
  const person = { id, name: 'Rin Vale', email: 'rin@example.test', team: null };
  const page = { items: [person], nextCursor: null, total: 1 };
  expect(NotificationPeople.parse(page)).toEqual(page);
  const missing = { ...page, items: [{ ...person, email: undefined }] };
  expect(NotificationPeople.safeParse(missing).success).toBe(false);
});

it('requests every match from the beginning only', () => {
  const all = { matches: 'all' };
  expect(NotificationPeopleQuery.parse(all)).toMatchObject(all);
  expect(NotificationPeopleQuery.safeParse({ ...all, cursor: 'more' }).success).toBe(false);
});

describe('writing a notification', () => {
  it('trims a single line and accepts plain text up to both limits', () => {
    expect(body.parse(valid)).toEqual({ ...valid, title: 'News' });
    const full = { ...valid, title: 'a'.repeat(80), message: 'b'.repeat(300), courseId: id };
    expect(body.safeParse(full).success).toBe(true);
  });
  it.each([
    { title: ' ' },
    { title: 'a'.repeat(81) },
    { title: 'a\nb' },
    { title: '\u200b' },
    { message: '\u200b\u2060' },
    { title: 'a\u2028b' },
    { message: '' },
    { message: 'b'.repeat(301) },
    { message: 'a\0b' },
    { audience: { kind: 'everyone', id } },
    { audience: { kind: 'team' } },
    { audience: { kind: 'course', id: 'bad' } },
    { courseId: 'bad' },
    { sendAt: 'tomorrow' },
    { organisationId: id },
  ])('rejects %j', (change) => {
    expect(body.safeParse({ ...valid, ...change }).success).toBe(false);
  });
  it('allows exactly 90 days ahead', () => {
    const now = Date.now();
    const at = (ms: number) =>
      body.safeParse({ ...valid, sendAt: new Date(now + 90 * 86400000 + ms).toISOString() })
        .success;
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
    try {
      expect(at(0)).toBe(true);
      expect(at(1)).toBe(false);
    } finally {
      clock.mockRestore();
    }
  });
});

it('accepts 500 distinct people and rejects 501, zero and repeated ids', () => {
  const ids = Array.from({ length: 500 }, () => crypto.randomUUID());
  const valid = (values: string[]) =>
    body.safeParse({
      title: 'Update',
      message: 'Welcome',
      audience: { kind: 'people', ids: values },
    }).success;
  expect(valid(ids)).toBe(true);
  for (const list of [[], [...ids, crypto.randomUUID()], [ids[0], ids[0].toUpperCase()]]) {
    expect(valid(list)).toBe(false);
  }
});
