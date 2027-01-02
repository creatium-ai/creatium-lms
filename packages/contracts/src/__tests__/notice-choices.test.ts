import { describe, expect, it } from 'vitest';
import { NOTICE_CHANNELS, NoticeChoiceBody, NoticeChoices, NoticeKey } from '../notice-choices.js';

describe('a choice of which notices somebody gets', () => {
  it.each(NoticeKey.options)('can turn off %s the way it is sent, and no other way', (notice) => {
    for (const channel of ['email', 'phone'] as const) {
      const isSent = NOTICE_CHANNELS[notice].includes(channel);
      expect(NoticeChoiceBody.safeParse({ notice, channel, on: false }).success).toBe(isSent);
    }
  });

  it.each(['own_sign_in', 'invite', 'sign_in_code', ''])('cannot turn off %j', (notice) => {
    const body = { notice, channel: 'email', on: false };
    expect(NoticeChoiceBody.safeParse(body).success).toBe(false);
  });

  it('is for the caller only: it cannot name a person', () => {
    const body = { notice: 'course_due', channel: 'email', on: false, userId: 'someone' };
    expect(NoticeChoiceBody.safeParse(body).success).toBe(false);
  });

  it('is still read by a page from before a new notice', () => {
    const items = [{ notice: 'something_new', channel: 'email', on: true }];
    expect(NoticeChoices.parse({ items })).toEqual({ items });
  });
});
