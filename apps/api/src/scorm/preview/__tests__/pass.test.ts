import { randomBytes, randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { secretBox, type SecretOwner } from '../../../modules/secrets/secret-box.js';
import { newToken } from '../../content/token.js';
import { openPass, type PassUse, PREVIEW_SECONDS, sealPass } from '../pass.js';

const NOW = Date.parse('2026-12-28T10:00:00.000Z');
const key = randomBytes(32);
const box = secretBox(key);
const seen = {
  organisationId: randomUUID(),
  userId: randomUUID(),
  courseId: randomUUID(),
  itemId: randomUUID(),
  packageId: randomUUID(),
  launchId: randomUUID(),
};
const sealed = () => sealPass(box, 'scorm', seen, NOW);

it('says who looks at which package, and fits in an address as it is', () => {
  const pass = sealed();
  expect(openPass(box, 'scorm', pass, NOW)).toEqual(seen);
  expect(encodeURIComponent(pass)).toBe(pass);
});

it('shows the company alone to whoever reads the address', () => {
  const { organisationId, ...hidden } = seen;
  expect(sealed()).toContain(organisationId);
  for (const id of Object.values(hidden)) {
    expect(Buffer.from(sealed().split('.')[2], 'base64url').toString('latin1')).not.toContain(id);
  }
});

it('is over after two hours', () => {
  const end = NOW + PREVIEW_SECONDS * 1000;
  expect(PREVIEW_SECONDS).toBe(7200);
  expect(openPass(box, 'scorm', sealed(), end - 1)).toEqual(seen);
  expect(openPass(box, 'scorm', sealed(), end)).toBeUndefined();
});

it('goes on while the install changes its key, and ends once the old one is gone', () => {
  const next = randomBytes(32);
  expect(openPass(secretBox(next, key), 'scorm', sealed(), NOW)).toEqual(seen);
  expect(openPass(secretBox(next), 'scorm', sealed(), NOW)).toBeUndefined();
});

it('does not open for another company, or once a letter of it was changed', () => {
  const [, keyId, text] = sealed().split('.');
  const letter = text.at(40) === 'A' ? 'B' : 'A';
  const changed = `${text.slice(0, 40)}${letter}${text.slice(41)}`;
  for (const parts of [
    [randomUUID(), keyId, text],
    [seen.organisationId, keyId, changed],
    [seen.organisationId, '0'.repeat(16), text],
  ]) {
    expect(openPass(box, 'scorm', parts.join('.'), NOW)).toBeUndefined();
  }
});

/** What else the install's key seals is no pass, and a pass is none of that. */
it.each<Pick<SecretOwner, 'secretFor'>>([
  {},
  { secretFor: 'ai-provider' },
  { secretFor: 'mail' },
  { secretFor: 'move' },
])('is not taken for what the same key seals for %j, nor that for it', (other) => {
  const { organisationId, ...rest } = seen;
  const owner = { organisationId, provider: 'scorm', ...other };
  const text = JSON.stringify({ ...rest, endsAt: NOW + 1000 });
  const { sealedKey, sealedWith } = box.seal(text, owner);
  const [, keyId, pass] = sealed().split('.');

  expect(
    openPass(box, 'scorm', [organisationId, sealedWith, sealedKey].join('.'), NOW),
  ).toBeUndefined();
  expect(box.open({ sealedKey: pass, sealedWith: keyId }, owner)).toBeUndefined();
});

it.each([
  {
    what: 'without a launch',
    text: JSON.stringify({ ...seen, launchId: undefined, endsAt: NOW + 1 }),
  },
  { what: 'without an end', text: JSON.stringify(seen) },
  { what: 'that is no JSON', text: 'x' },
])('is not one $what, though the install sealed it', ({ text }) => {
  const { organisationId } = seen;
  const owner: SecretOwner = { organisationId, provider: 'scorm', secretFor: 'course-preview' };
  const { sealedKey, sealedWith } = box.seal(text, owner);
  const pass = [organisationId, sealedWith, sealedKey].join('.');

  expect(box.open({ sealedKey, sealedWith }, owner)).toBe(text);
  expect(openPass(box, 'scorm', pass, NOW)).toBeUndefined();
});

it('opens for its own use alone', () => {
  const uses: PassUse[] = ['scorm', 'cmi5-files', 'cmi5-records'];
  for (const use of uses) {
    const pass = sealPass(box, use, seen, NOW);
    expect(uses.filter((other) => openPass(box, other, pass, NOW))).toEqual([use]);
  }
});

it.each([undefined, '', 'x', ['a', 'b'], newToken().token])('is not %j', (sent) => {
  expect(openPass(box, 'scorm', sent, NOW)).toBeUndefined();
});
