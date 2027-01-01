import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import { describe, expect, it } from 'vitest';
import { signInRequestUrl, verifyVisit, type ExpectedVisit } from '../visit.js';
import { AGS_SCOPES, CLAIMS, LTI_VERSION, RESOURCE_LINK_REQUEST } from '../vocabulary.js';

const ISSUER = 'https://campus.example.org';
const LAUNCH = 'https://lms.example.org/auth/lti/1/launch';
const LINE = `${ISSUER}/lines/7`;
const now = new Date('2026-12-01T10:00:00Z');
const at = now.getTime() / 1000;

const pair = await generateKeyPair('RS256');
const stranger = await generateKeyPair('RS256');
const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k', alg: 'RS256' };
const expected: ExpectedVisit = {
  issuer: ISSUER,
  clientId: 'our-client',
  deploymentId: 'deployment-1',
  targetLinkUri: LAUNCH,
  keys: createLocalJWKSet({ keys: [jwk] }),
  now,
};

const signed = (claims: JWTPayload = {}, key = pair.privateKey) =>
  new SignJWT({
    iss: ISSUER,
    aud: 'our-client',
    sub: 'person-7',
    iat: at,
    exp: at + 60,
    nonce: 'n-1',
    name: 'Asha Rao',
    email: 'asha@example.org',
    [CLAIMS.messageType]: RESOURCE_LINK_REQUEST,
    [CLAIMS.version]: LTI_VERSION,
    [CLAIMS.deploymentId]: 'deployment-1',
    [CLAIMS.targetLinkUri]: LAUNCH,
    [CLAIMS.ags]: { scope: [AGS_SCOPES.score], lineitem: LINE },
    ...claims,
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'k' })
    .sign(key);

describe('somebody who comes from another LMS', () => {
  it('is who that LMS signed for, without their email', async () => {
    expect(await verifyVisit(await signed(), expected)).toEqual({
      ok: true,
      visit: { nonce: 'n-1', subject: 'person-7', name: 'Asha Rao', lineItem: LINE },
    });
  });

  it.each<[string, JWTPayload]>([
    ['another LMS', { iss: 'https://elsewhere.example.org' }],
    ['a token for another tool', { aud: 'their-client' }],
    ['a token for several that does not say it is for us', { aud: ['our-client', 'their-client'] }],
    ['a token for several made for another', { aud: ['our-client', 'x'], azp: 'x' }],
    ['another deployment', { [CLAIMS.deploymentId]: 'deployment-2' }],
    ['another message', { [CLAIMS.messageType]: 'LtiDeepLinkingRequest' }],
    ['another version', { [CLAIMS.version]: '1.1' }],
    ['a launch of another address', { [CLAIMS.targetLinkUri]: `${LAUNCH}/2` }],
    ['nobody', { sub: undefined }],
    ['an empty person', { sub: ' ' }],
    ['no nonce', { nonce: undefined }],
    ['a token that ran out', { iat: at - 200, exp: at - 120 }],
    ['an old token that says it lasts', { iat: at - 3600, exp: at + 3600 }],
    ['a token from the future', { iat: at + 600, exp: at + 700 }],
  ])('is refused with %s', async (_what, claims) => {
    expect(await verifyVisit(await signed(claims), expected)).toMatchObject({ ok: false });
  });

  it('is refused when somebody else signed', async () => {
    const forged = await signed({}, stranger.privateKey);
    expect(await verifyVisit(forged, expected)).toMatchObject({ ok: false });
  });

  it('is refused without a signature, or with one of a shared secret', async () => {
    const [, payload] = (await signed()).split('.');
    const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${payload}.`;
    const shared = await new SignJWT({ iss: ISSUER, aud: 'our-client', iat: at, exp: at + 60 })
      .setProtectedHeader({ alg: 'HS256', kid: 'k' })
      .sign(new TextEncoder().encode(JSON.stringify(jwk)));
    expect(await verifyVisit(none, expected)).toMatchObject({ ok: false });
    expect(await verifyVisit(shared, expected)).toMatchObject({ ok: false });
  });

  it('has nowhere for a score unless the other LMS allows one', async () => {
    const token = await signed({ [CLAIMS.ags]: { scope: [], lineitem: LINE } });
    const result = await verifyVisit(token, expected);
    expect(result).toMatchObject({ ok: true });
    expect(result).not.toHaveProperty('visit.lineItem');
  });

  it('passes on that the keys could not be read, which is no fault of the token', async () => {
    const keys = () => Promise.reject(new TypeError('no network'));
    await expect(verifyVisit(await signed(), { ...expected, keys })).rejects.toThrow('no network');
  });
});

it('asks the other LMS to sign somebody in, and keeps what its address has already', () => {
  const url = new URL(
    signInRequestUrl({
      authenticationUrl: `${ISSUER}/auth?tenant=4`,
      clientId: 'our-client',
      redirectUri: LAUNCH,
      loginHint: 'hint',
      state: 's',
      nonce: 'n',
    }),
  );
  expect(Object.fromEntries(url.searchParams)).toEqual({
    tenant: '4',
    scope: 'openid',
    response_type: 'id_token',
    response_mode: 'form_post',
    prompt: 'none',
    client_id: 'our-client',
    redirect_uri: LAUNCH,
    login_hint: 'hint',
    state: 's',
    nonce: 'n',
  });
});
