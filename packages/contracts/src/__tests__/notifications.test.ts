import { describe, expect, it, vi } from 'vitest';
import { CreateNotificationBody as body } from '../notifications.js';

const valid = {
  title: ' News ',
  message: 'First line\nSecond line',
  audience: { kind: 'everyone' },
};
const id = '81434586-7b07-411d-abc1-f4a3c3770000';
describe('writing a notification', () => {
  it('trims a single line and accepts plain text up to both limits', () => {
    expect(body.parse(valid)).toEqual({ ...valid, title: 'News' });
    expect(
      body.safeParse({ ...valid, title: 'a'.repeat(80), message: 'b'.repeat(300), courseId: id })
        .success,
    ).toBe(true);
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
