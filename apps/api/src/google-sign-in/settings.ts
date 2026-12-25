import { isRealInstall } from '../config.js';

type Env = Readonly<Record<string, string | undefined>>;

const CLIENT_ID = 'GOOGLE_CLIENT_ID';
const CLIENT_SECRET = 'GOOGLE_CLIENT_SECRET';
const TEST_PROVIDER = 'GOOGLE_TEST_PROVIDER';

export interface Provider {
  issuers: string[];
  authorizeUrl: string;
  tokenUrl: string;
  keysUrl: string;
}

export interface GoogleSettings extends Provider {
  clientId: string;
  clientSecret: string;
}

/** `problem` names a setting and never holds a value. Left out when nothing was set. */
export type GoogleRead = { on: true; settings: GoogleSettings } | { on: false; problem?: string };

const GOOGLE: Provider = {
  issuers: ['https://accounts.google.com', 'accounts.google.com'],
  authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenUrl: 'https://oauth2.googleapis.com/token',
  keysUrl: 'https://www.googleapis.com/oauth2/v3/certs',
};

const ON_THIS_MACHINE = /^http:\/\/(localhost|127\.0\.0\.1):\d{1,5}$/;

/** A stand-in on this machine, for tests. Whoever runs it can sign in as anybody. */
const standIn = (origin: string): Provider => ({
  issuers: [origin],
  authorizeUrl: `${origin}/authorize`,
  tokenUrl: `${origin}/token`,
  keysUrl: `${origin}/certs`,
});

/** Undefined for a stand-in that is not allowed here. */
function providerOf(env: Env): Provider | undefined {
  const test = env[TEST_PROVIDER]?.trim();
  if (!test) {
    return GOOGLE;
  }
  return isRealInstall(env) || !ON_THIS_MACHINE.test(test) ? undefined : standIn(test);
}

/**
 * Google sign-in is on only with both settings. A stand-in needs more than its own setting: the
 * API must be started for development or a test by name, and the address must be this machine's.
 * Anywhere else that setting turns Google sign-in off, so it can never be taken for the real one.
 */
export function googleSettings(env: Env): GoogleRead {
  const clientId = env[CLIENT_ID]?.trim();
  const clientSecret = env[CLIENT_SECRET]?.trim();
  if (!clientId && !clientSecret) {
    return { on: false };
  }
  if (!clientId || !clientSecret) {
    return { on: false, problem: `${clientId ? CLIENT_SECRET : CLIENT_ID} is not set` };
  }
  const provider = providerOf(env);
  return provider
    ? { on: true, settings: { clientId, clientSecret, ...provider } }
    : { on: false, problem: `${TEST_PROVIDER} is for tests on one machine only` };
}
