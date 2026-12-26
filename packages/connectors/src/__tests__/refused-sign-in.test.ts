import { afterEach, describe, expect, it, vi } from 'vitest';
import { hubspotProvider } from '../hubspot.js';
import { jiraProvider } from '../jira.js';
import * as makers from '../providers.js';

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

// What each said about an app that does not exist, on December 25, 2026.
const NO_SUCH_APP = {
  google_drive: [401, { error: 'invalid_client', error_description: 'x' }],
  google_calendar: [401, { error: 'invalid_client', error_description: 'x' }],
  linear: [400, { error: 'invalid_client', error_description: 'x' }],
  notion: [401, { error: 'invalid_client', request_id: 'x' }],
  salesforce: [400, { error: 'invalid_client_id', error_description: 'x' }],
  github: [404, { error: 'Not Found' }],
} as const;
// These look at the code first, so they say nothing about the app.
const SAYS_NOTHING = {
  jira: [400, { error: 'invalid_request', error_description: 'authorization_code is invalid' }],
  hubspot: [400, { error: 'invalid_request', status: 'BAD_AUTH_CODE' }],
  onedrive: [400, { error: 'invalid_grant', error_description: 'AADSTS9002313: x' }],
  outlook_calendar: [400, { error: 'invalid_grant', error_description: 'AADSTS9002313: x' }],
} as const;
const provider = (id: string) => {
  const found = Object.values(makers)
    .map((make) => make())
    .find((one) => one.id === id);
  if (!found) {
    throw new Error(`there is no ${id}`);
  }
  return found;
};
const refuses = (id: string) => provider(id).refusesApp(APP, BACK.returnUrl, signal());

describe('an app that is about to be saved', () => {
  it('is looked at for every provider', () => {
    const covered = [...Object.keys(NO_SUCH_APP), ...Object.keys(SAYS_NOTHING)].sort();
    expect(covered).toEqual(
      Object.values(makers)
        .map((make) => make().id)
        .sort(),
    );
  });

  it.each(Object.entries(NO_SUCH_APP))('is refused when %s does not know it', async (id, said) => {
    answer({ status: said[0], body: said[1] });
    expect(await refuses(id)).toBe(true);
  });

  it.each(Object.entries(SAYS_NOTHING))('is not refused when %s does not say', async (id, said) => {
    answer({ status: said[0], body: said[1] });
    expect(await refuses(id)).toBe(false);
  });

  it('is refused for a wrong secret at GitHub, which says so with a status of yes', async () => {
    answer({ status: 200, body: { error: 'incorrect_client_credentials' } });
    expect(await refuses('github')).toBe(true);
  });

  it.each([
    { status: 400, body: { error: 'invalid_grant' } },
    { status: 200, body: { error: 'bad_verification_code' } },
    { status: 400, body: { error: 'redirect_uri_mismatch' } },
    { status: 429, body: { error: 'too_many_requests' } },
    { status: 503, body: {} },
  ])('is never refused for another reason: %j', async (said) => {
    answer(said);
    for (const id of Object.keys(NO_SUCH_APP)) {
      expect(await refuses(id)).toBe(false);
    }
  });
});
