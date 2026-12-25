import { afterEach, expect, it, vi } from 'vitest';
import { hubspotProvider } from '../hubspot.js';
import { jiraProvider } from '../jira.js';

const APP = { clientId: 'app', clientSecret: 'secret' };
const BACK = {
  code: 'old',
  verifier: 'v',
  returnUrl: 'https://lms.example.com/connections/return',
};
const signal = () => AbortSignal.timeout(5000);

// As the providers themselves answered on December 25, 2026.
const HUBSPOT = { message: 'x', correlationId: 'x', error: 'invalid_request' };
const CASES = [
  {
    name: 'HubSpot',
    provider: hubspotProvider,
    token: { status: 400, body: { ...HUBSPOT, status: 'BAD_REFRESH_TOKEN' } },
    code: { status: 400, body: { ...HUBSPOT, status: 'BAD_AUTH_CODE' } },
  },
  {
    name: 'Jira',
    provider: jiraProvider,
    token: {
      status: 403,
      body: { error: 'unauthorized_client', error_description: 'refresh_token is invalid' },
    },
    code: {
      status: 400,
      body: { error: 'invalid_request', error_description: 'authorization_code is invalid' },
    },
  },
];
const answer = ({ status, body }: { status: number; body: object }) =>
  vi.stubGlobal('fetch', async () => Response.json(body, { status }));

afterEach(() => vi.unstubAllGlobals());

it.each(CASES)('asks to connect again when $name ended the sign-in', async (one) => {
  answer(one.token);
  const connector = one.provider().open(APP, 'ended', async () => {});
  await expect(connector.check(signal())).rejects.toMatchObject({ reason: 'key_refused' });
});

it.each(CASES)('asks to connect again when a code is too old for $name', async (one) => {
  answer(one.code);
  const finished = one.provider().finish(APP, BACK, signal());
  await expect(finished).rejects.toMatchObject({ reason: 'key_refused' });
});

it.each(CASES)('still says the app is wrong when $name refuses the app', async (one) => {
  answer({ status: 401, body: { error: 'invalid_client', error_description: 'x' } });
  const finished = one.provider().finish(APP, BACK, signal());
  await expect(finished).rejects.toMatchObject({ reason: 'app_refused' });
});
