import { it, expect } from 'vitest';
import { CLAIMS, DL, readChoiceClaims } from '../index.js';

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
it.each([
  { a: 1 },
  { a: 'x'.repeat(1025) },
  Object.fromEntries(Array.from({ length: 51 }, (_, i) => [i, 'a'])),
])('refuses invalid parameters %#', (custom) => {
  expect(read([{ ...item, custom }])).toBeUndefined();
});
