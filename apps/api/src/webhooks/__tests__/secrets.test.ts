import { describe, expect, it } from 'vitest';
import { secretBox } from '../../modules/secrets/secret-box.js';
import { openSecrets, sealSecret, sealedAgain } from '../secrets.js';

const box = secretBox(Buffer.alloc(32, 1));
const otherKey = secretBox(Buffer.alloc(32, 2));
const NOW = new Date('2026-05-04T10:00:00Z');
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const PLACE = {
  organisationId: '11111111-1111-4111-8111-111111111111',
  id: '22222222-2222-4222-8222-222222222222',
  url: 'https://hooks.example.test/one',
};
const NO_OLD = { oldSealedSecret: null, oldSealedWith: null, oldSecretUntil: null };

const row = { ...PLACE, ...sealSecret(box, PLACE, 'whsec_new'), ...NO_OLD };
const old = sealSecret(box, PLACE, 'whsec_old');
const changing = {
  ...row,
  oldSealedSecret: old.sealedSecret,
  oldSealedWith: old.sealedWith,
  oldSecretUntil: at(1),
};

describe('opening the secrets of an address', () => {
  it('gives the old one second, for as long as it lasts', () => {
    expect(openSecrets(box, row, NOW)).toEqual(['whsec_new']);
    expect(openSecrets(box, changing, NOW)).toEqual(['whsec_new', 'whsec_old']);
    expect(openSecrets(box, changing, at(1))).toEqual(['whsec_new']);
  });

  it.each([
    ['another company', { organisationId: '33333333-3333-4333-8333-333333333333' }],
    ['another endpoint', { id: '44444444-4444-4444-8444-444444444444' }],
    ['another address', { url: 'https://elsewhere.example.test/' }],
  ])('opens nothing that was put at %s in the database', (_what, moved) => {
    expect(openSecrets(box, { ...changing, ...moved }, NOW)).toBeUndefined();
  });

  it('never signs with only the old one', () => {
    const lost = sealSecret(otherKey, PLACE, 'whsec_new');
    expect(openSecrets(box, { ...changing, ...lost }, NOW)).toBeUndefined();
  });

  it('goes on without an old one that it cannot open', () => {
    const lost = { oldSealedSecret: 'broken' };
    expect(openSecrets(box, { ...changing, ...lost }, NOW)).toEqual(['whsec_new']);
  });
});

describe('sealing them again', () => {
  const url = 'https://hooks.example.test/two';

  it('binds both to the new address, and keeps the end of the old one', () => {
    const sealed = sealedAgain(box, changing, { url, now: NOW });
    expect(sealed?.oldSecretUntil).toEqual(changing.oldSecretUntil);
    const moved = { ...changing, ...sealed };
    expect(openSecrets(box, { ...moved, url }, NOW)).toEqual(['whsec_new', 'whsec_old']);
    expect(openSecrets(box, moved, NOW)).toBeUndefined();
  });

  it('leaves out an old one that is over', () => {
    expect(sealedAgain(box, changing, { url, now: at(2) })).toMatchObject(NO_OLD);
  });

  it('has nothing to seal when the secret is lost', () => {
    expect(sealedAgain(otherKey, changing, { url, now: NOW })).toBeUndefined();
  });
});
