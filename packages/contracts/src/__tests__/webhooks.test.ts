import { describe, expect, it } from 'vitest';
import { AddWebhookBody, ChangeWebhookBody, WEBHOOK_EVENTS, WEBHOOK_TEST } from '../webhooks.js';

const GIVEN = { url: 'https://hooks.example.test/lms', events: ['course.completed'] };
const added = (more: object) => AddWebhookBody.safeParse({ ...GIVEN, ...more });

describe('an address to add', () => {
  it('sends no names unless that is asked for', () => {
    expect(added({}).data).toEqual({ ...GIVEN, withNameAndEmail: false });
  });

  it.each([
    ['a login in the address', { url: 'https://user:secret@hooks.example.test/' }],
    ['a user name in the address', { url: 'https://user@hooks.example.test/' }],
    ['no address of a server', { url: 'hooks.example.test' }],
    ['another kind of address', { url: 'ftp://hooks.example.test/' }],
    ['no event', { events: [] }],
    ['an event twice', { events: ['course.completed', 'course.completed'] }],
    ['an event nobody knows', { events: ['course.opened'] }],
    ['the event of a test', { events: [WEBHOOK_TEST] }],
    ['a secret of their own', { secret: 'whsec_mine' }],
  ])('is refused with %s', (_what, wrong) => {
    expect(added(wrong).success).toBe(false);
  });
});

describe('a change', () => {
  it('leaves out what stays, and says what its sender saw', () => {
    expect(ChangeWebhookBody.parse({ revision: 2, isOn: false })).toEqual({
      revision: 2,
      isOn: false,
    });
    expect(ChangeWebhookBody.safeParse({ isOn: false }).success).toBe(false);
  });
});

it('never uses the name of a test for something that happened', () => {
  expect(WEBHOOK_EVENTS).not.toContain(WEBHOOK_TEST);
});
