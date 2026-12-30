import { createRemoteJWKSet, customFetch, type FlattenedJWSInput } from 'jose';
import { openLongAnswers, type LongAnswer, type LongAnswers } from '@open-lms/connectors/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadVerifierSettings } from '../../auth/settings.js';
import { createTokenVerifier } from '../../auth/token.js';
import { discoverIssuer } from '../../config.js';
import { googlePerson } from '../../google-sign-in/provider.js';
import { callProvider } from '../../modules/ai-provider/call.js';
import { readCreatium } from '../../modules/creatium/call.js';
import { fetchHttp } from '../../sign-in-accounts/http.js';
import { limitedFetch, SIGN_IN_ANSWER_BYTES } from '../limited-fetch.js';

const MIB = 1024 * 1024;
const SOON_MS = 1000;

let long: LongAnswers;
// One for each test: an answer that is still being sent must not fail the next one.
beforeEach(async () => {
  long = await openLongAnswers();
});
afterEach(() => long.close());

// Each has a time limit of its own, of some seconds. Here it is as short for all.
beforeEach(() => {
  const real = AbortSignal.timeout.bind(AbortSignal);
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => real(Math.min(ms, SOON_MS)));
});
afterEach(() => void vi.restoreAllMocks());

const google = (at: string) =>
  googlePerson(
    {
      clientId: 'client',
      clientSecret: 'app',
      issuers: [at],
      authorizeUrl: at,
      tokenUrl: at,
      keysUrl: at,
    },
    'https://lms.example.test/back',
  )({ code: 'code', verifier: 'verifier', nonce: 'nonce' });

const askAi = (at: string) =>
  callProvider(
    'azure_openai',
    { endpoint: at, model: 'model', key: 'key', prompt: 'Hello', maxTokens: 5 },
    { timeoutMs: 6000 },
  );

const askCreatium = (address: string) => readCreatium('', { address, key: 'key', timeoutMs: 6000 });

const encoded = (part: object) => Buffer.from(JSON.stringify(part)).toString('base64url');
const TOKEN = `${encoded({ alg: 'RS256', kid: 'k1' })}.${encoded({ sub: 'x' })}.AAAA`;
const checkToken = (at: string) =>
  createTokenVerifier({ issuer: at, audience: 'lms', jwksUrl: new URL(at) })(TOKEN);

/** Who asks, how, and what whoever waits for it is told. */
const READERS: [string, (at: string) => Promise<unknown>, object][] = [
  [
    'the accounts at the sign-in server',
    (at) => fetchHttp()({ method: 'GET', url: at }),
    { name: 'AccountsFault' },
  ],
  [
    'the address of the sign-in keys',
    (at) => loadVerifierSettings({ OIDC_ISSUER: at, OIDC_AUDIENCE: 'lms' }),
    { name: /TimeoutError|AnswerTooLargeError/ },
  ],
  ['the sign-in keys', checkToken, { code: 'auth_unavailable' }],
  ['Google', google, { code: 'validation_failed' }],
  ['an AI provider', askAi, { reason: 'unreachable' }],
  ['Creatium', askCreatium, { reason: 'unreachable' }],
];

describe.each(READERS)(
  'an answer that does not end, asked for %s',
  { timeout: 8000 },
  (_who, ask, told) => {
    it.each<LongAnswer>(['large', 'large_with_length'])(
      'is read up to a size: %s',
      async (kind) => {
        const failure: unknown = await ask(long.url(kind)).catch((err: unknown) => err);

        expectTold(failure, told);
        await long.allClosed();
        expect(long.sentBytes()).toBeLessThan(20 * MIB);
      },
    );

    it('is read for a time', async () => {
      const failure: unknown = await ask(long.url('slow')).catch((err: unknown) => err);

      expectTold(failure, told);
      await long.allClosed();
    });
  },
);

function expectTold(failure: unknown, told: object): void {
  for (const [name, value] of Object.entries(told)) {
    const said = String((failure as Record<string, unknown>)[name]);
    expect(said).toMatch(value as string | RegExp);
  }
}

describe('the issuer, looked for at the start', () => {
  const at = (kind: LongAnswer) => ({
    OIDC_JWKS_URL: `${long.url(kind)}/realms/lms/protocol/openid-connect/certs`,
  });

  it.each<[LongAnswer, string]>([
    ['slow', 'TimeoutError'],
    ['large', 'AnswerTooLargeError'],
  ])('is not waited for without an end: %s', async (kind, name) => {
    await expect(discoverIssuer(at(kind))).rejects.toMatchObject({ name });
    await long.allClosed();
  });
});

it('a key set of many keys is far below the size', async () => {
  // Three times the keys of the largest set known here, each with a certificate of 2 KB.
  const keys = Array.from({ length: 60 }, (_, at) => ({
    kty: 'RSA',
    use: 'sig',
    alg: 'RS256',
    kid: `k${at}`,
    e: 'AQAB',
    n: 'A'.repeat(342),
    x5c: ['A'.repeat(2048)],
  }));
  const body = JSON.stringify({ keys });
  expect(body.length * 5).toBeLessThan(SIGN_IN_ANSWER_BYTES);
  const send = limitedFetch(async () => new Response(body), SIGN_IN_ANSWER_BYTES);
  const find = createRemoteJWKSet(new URL('https://sign-in.test/keys'), { [customFetch]: send });

  const found = find({ alg: 'RS256', kid: 'k59' }, {} as FlattenedJWSInput);

  await expect(found).resolves.toBeDefined();
});
