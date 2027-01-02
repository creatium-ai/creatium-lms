import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { secretBox } from '../../secrets/secret-box.js';
import { meetingOwner, meetingsOf } from '../settings.js';

const AT = {
  organisationId: 'org-1',
  provider: 'bigbluebutton',
  address: 'https://meet.example.test/bigbluebutton',
} as const;

it('opens a secret for its own company and its own address only', () => {
  const box = secretBox(randomBytes(32));
  const sealed = box.seal('made-up-secret', meetingOwner(AT));
  expect(box.open(sealed, meetingOwner(AT))).toBe('made-up-secret');
  const others = [
    meetingOwner({ ...AT, organisationId: 'org-2' }),
    meetingOwner({ ...AT, address: 'https://other.example.test/bigbluebutton' }),
    { ...meetingOwner(AT), secretFor: 'mail' as const },
  ];
  expect(others.map((owner) => box.open(sealed, owner))).toEqual(others.map(() => undefined));
});

describe('where meeting servers may be called', () => {
  it('is nowhere on an install that keeps what it knows of people to itself', () => {
    expect(meetingsOf({}, { status: 'ready', noLearnerData: true }).status).toBe('internal_only');
    expect(meetingsOf({}, { status: 'internal_only' }).status).toBe('internal_only');
    expect(meetingsOf({}, { status: 'ready' }).status).toBe('ready');
  });

  const refused = { name: 'AddressNotAllowed' };
  it.each(['https://127.0.0.1/', 'https://[::1]/', 'https://169.254.169.254/'])(
    'is never %s',
    async (address) => {
      await expect(meetingsOf({}, { status: 'ready' }).fetch(address)).rejects.toMatchObject(
        refused,
      );
    },
  );

  it.each(['https://10.0.0.8/', 'https://192.168.1.4/'])(
    'is not inside the network of a server that strangers open companies on: %s',
    async (address) => {
      const shared = meetingsOf({ COMPANY_SIGN_UP: 'true' }, { status: 'ready' });
      await expect(shared.fetch(address)).rejects.toMatchObject(refused);
    },
  );
});
