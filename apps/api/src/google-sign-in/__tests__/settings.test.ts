import { describe, expect, it } from 'vitest';
import { googleSettings } from '../settings.js';

const both = { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'hidden' };
const LOCAL = 'http://127.0.0.1:9';

describe('the Google settings', () => {
  it('are off with nothing set, and say nothing about it', () => {
    expect(googleSettings({ GOOGLE_CLIENT_ID: ' ' })).toEqual({ on: false });
  });

  it.each([
    ['GOOGLE_CLIENT_SECRET', { GOOGLE_CLIENT_ID: 'id' }],
    ['GOOGLE_CLIENT_ID', { GOOGLE_CLIENT_SECRET: 'hidden' }],
  ])('name the missing one, %s, and never a value', (name, env) => {
    expect(googleSettings(env)).toEqual({ on: false, problem: `${name} is not set` });
  });

  it('lead to Google itself', () => {
    const read = googleSettings({ ...both, NODE_ENV: 'production' });
    const { authorizeUrl, tokenUrl, keysUrl } = (read.on && read.settings) || {};
    expect([authorizeUrl, tokenUrl, keysUrl].map((url) => new URL(url ?? '').host)).toEqual([
      'accounts.google.com',
      'oauth2.googleapis.com',
      'www.googleapis.com',
    ]);
  });

  it('take a stand-in in development and tests only', () => {
    const read = googleSettings({ ...both, NODE_ENV: 'test', GOOGLE_TEST_PROVIDER: LOCAL });
    expect(read).toMatchObject({ on: true, settings: { tokenUrl: `${LOCAL}/token` } });
  });

  it.each([
    ['in production', 'production', LOCAL],
    ['where nobody said what this is', undefined, LOCAL],
    ['on another machine', 'test', 'http://192.0.2.4:9'],
    ['at a name that only starts like this machine', 'test', 'http://localhost.example.test:9'],
    ['with somebody in front of the host', 'test', 'http://localhost:9@example.test'],
  ])('are off with a stand-in %s', (_where, NODE_ENV, GOOGLE_TEST_PROVIDER) => {
    expect(googleSettings({ ...both, NODE_ENV, GOOGLE_TEST_PROVIDER })).toEqual({
      on: false,
      problem: 'GOOGLE_TEST_PROVIDER is for tests on one machine only',
    });
  });
});
