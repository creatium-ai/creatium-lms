import { describe, expect, it } from 'vitest';
import {
  LearnerNotification,
  MessageText,
  SendMessageBody,
  UnopenedNotifications,
} from '../index.js';

const ID = '0B8F6A0E-6A55-4D0E-9D55-0D0F5F8F6A01';

describe('the text of a message', () => {
  it.each([
    ['one line', 'Hello', true],
    ['more lines', 'Hello\n\nthere', true],
    ['an emoji', '\u{1F44D}', true],
    ['2,000 characters', 'a'.repeat(2000), true],
    ['one more', 'a'.repeat(2001), false],
    ['only spaces', ' \n ', false],
    ['only characters nobody sees', '\u200b\u200b', false],
    ['a control character', 'a\u0000b', false],
  ])('%s', (_what, text, fits) => {
    expect(MessageText.safeParse(text).success).toBe(fits);
  });
});

it('a message has one spelling of its ids, and nothing else', () => {
  const body = { id: ID, personId: ID, text: ' Hi ' };
  const id = ID.toLowerCase();
  expect(SendMessageBody.parse(body)).toEqual({ id, personId: id, text: 'Hi' });
  expect(SendMessageBody.safeParse({ ...body, to: 'everyone' }).success).toBe(false);
});

it('an older page reads what has nothing about messages', () => {
  expect(UnopenedNotifications.parse({ count: 2 })).toEqual({ count: 2 });
  const old = { id: ID, title: 'News', message: 'Read it', when: '2026-12-01', opened: false };
  expect(LearnerNotification.parse(old)).toEqual(old);
});
