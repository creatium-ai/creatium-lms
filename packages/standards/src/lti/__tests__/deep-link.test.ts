import { it, expect } from 'vitest';
import { generateKeyPair, SignJWT, UnsecuredJWT, type JWTPayload } from 'jose';
import { CLAIMS, DL, readChoiceClaims, verifyChoice } from '../index.js';

const expected = {
  issuer: 'platform',
  clientId: 'tool',
  deploymentId: 'deployment',
  data: 'opaque',
  targetLinkUri: 'https://tool.example.org/',
};
const item = { type: 'ltiResourceLink' };
const claims = {
  iss: 'tool',
  aud: ['platform'],
  nonce: 'unique',
  [CLAIMS.messageType]: 'LtiDeepLinkingResponse',
  [CLAIMS.version]: '1.3.0',
  [CLAIMS.deploymentId]: 'deployment',
  [DL + 'data']: 'opaque',
};
const read = (items: unknown) =>
  readChoiceClaims({ ...claims, [DL + 'content_items']: items }, expected);
it('accepts one resource, using plain text and the registered address by default', () => {
  expect(read([{ ...item, text: '<b>Go</b>\0 now', custom: { id: 'a' } }])).toMatchObject({
    title: 'Go now',
    url: expected.targetLinkUri,
    custom: { id: 'a' },
  });
  expect(read([{ ...item, title: 'a'.repeat(300) }])?.title).toHaveLength(200);
  expect(read([])?.outcome).toBe('empty');
});
it('remembers that the tool gave no address, also when it gave its own', () => {
  expect(read([item])).toMatchObject({ toolAddress: true });
  const url = expected.targetLinkUri;
  expect(read([{ ...item, url }])).not.toHaveProperty('toolAddress');
});
it('reads only the start of a long title', () => {
  const title = 'Go ' + '<'.repeat(300_000) + '<b>late</b>';
  const began = performance.now();
  expect(read([{ ...item, title }])?.title).toBe('Go ' + '<'.repeat(197));
  // Reading all of it took more than a minute.
  expect(performance.now() - began).toBeLessThan(2000);
});
it.each([
  { a: 1 },
  { a: 'x'.repeat(1025) },
  Object.fromEntries(Array.from({ length: 51 }, (_, i) => [i, 'a'])),
])('refuses invalid parameters %#', (custom) => {
  expect(read([{ ...item, custom }])).toBeUndefined();
});

const now = new Date();
const iat = Math.floor(now.getTime() / 1000);
const content = DL + 'content_items';
const payload = { ...claims, iat, exp: iat + 300, [content]: [item] };
const keys = generateKeyPair('RS256');
async function verify(change: JWTPayload, alg = 'RS256') {
  const { publicKey, privateKey } = await keys;
  const body = { ...payload, ...change };
  const jwt =
    alg === 'none'
      ? new UnsecuredJWT(body).encode()
      : await new SignJWT(body)
          .setProtectedHeader({ alg })
          .sign(alg === 'HS256' ? crypto.getRandomValues(new Uint8Array(32)) : privateKey);
  return verifyChoice(jwt, expected, async () => publicKey, now);
}
const withItem = (extra: object) => ({ [content]: [{ ...item, ...extra }] });
it.each([
  ['issuer', { iss: 'other' }],
  ['audience', { aud: ['platform', 'extra'] }],
  ['authorized party', { azp: 'other' }],
  ['deployment', { [CLAIMS.deploymentId]: 'other' }],
  ['data', { [DL + 'data']: 'other' }],
  ['message', { [CLAIMS.messageType]: 'other' }],
  ['version', { [CLAIMS.version]: 'other' }],
  ['missing nonce', { nonce: undefined }],
  ['long nonce', { nonce: 'a'.repeat(256) }],
  ['missing iat', { iat: undefined }],
  ['missing exp', { exp: undefined }],
  ['lifetime', { exp: iat + 301 }],
  ['expired', { iat: iat - 400, exp: iat - 100 }],
  ['future', { iat: iat + 120 }],
  ['multiple', { [content]: [item, item] }],
  ['type', withItem({ type: 'html' })],
  ['address', withItem({ url: 'x'.repeat(2049) })],
  ['value type', withItem({ custom: { id: 2 } })],
  ['value length', withItem({ custom: { id: 'x'.repeat(1025) } })],
  ['key length', withItem({ custom: { ['x'.repeat(65)]: 'a' } })],
  [
    'count',
    withItem({ custom: Object.fromEntries(Array.from({ length: 51 }, (_, i) => [i, 'x'])) }),
  ],
] as [string, JWTPayload][])('refuses a signed response with invalid %s', async (_, change) => {
  expect(await verify(change).catch(() => undefined)).toBeUndefined();
});
it.each(['none', 'HS256'])('refuses %s', async (alg) => {
  await expect(verify({}, alg)).rejects.toThrow();
});
it('accepts a resource at the limits and treats a signed error as an error', async () => {
  expect(await verify(withItem({ custom: { ['k'.repeat(64)]: 'x'.repeat(1024) } }))).toMatchObject({
    outcome: 'chosen',
  });
  expect(await verify({ [DL + 'errormsg']: 'private' })).toEqual({
    outcome: 'error',
    nonce: 'unique',
  });
});
