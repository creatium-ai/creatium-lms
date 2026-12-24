import { SignInSettings, type UpdateSignInSettings } from '@open-lms/contracts';
import { issuerSetting, validateIssuer } from '../config.js';
import { ApiError } from '../errors.js';
import { fetchHttp, type Http } from '../sign-in-accounts/http.js';
import { accountSettings, type AccountSettings } from '../sign-in-accounts/settings.js';
import { tokenSource, type Tokens } from '../sign-in-accounts/token.js';
import { adminMfaRequired } from './settings.js';

type Env = Record<string, string | undefined>;
const bridgeReply = SignInSettings.omit({ editable: true });

function unavailable() {
  return new ApiError('auth_unavailable', 'Sign-in settings are temporarily unavailable.');
}

function bridgeSettings(env: Env): AccountSettings {
  const { LMS_SIGN_IN_CLIENT_ID: clientId, LMS_SIGN_IN_CLIENT_SECRET: clientSecret } = env;
  const issuer = issuerSetting(env);
  if (!issuer || !clientId?.trim() || !clientSecret?.trim()) {
    throw unavailable();
  }
  const url = validateIssuer('OIDC_ISSUER', issuer);
  const parts = /^(.*)\/realms\/([^/]+)\/?$/.exec(url.pathname);
  if (!parts?.[2]) {
    throw unavailable();
  }
  const realm = decodeURIComponent(parts[2]);
  const baseUrl = env.SIGN_IN_ACCOUNTS_URL
    ? validateIssuer('SIGN_IN_ACCOUNTS_URL', env.SIGN_IN_ACCOUNTS_URL).href.replace(/\/+$/, '')
    : url.origin + parts[1];
  return { baseUrl, realm, clientId, clientSecret, adminRole: 'lms-admin' };
}

let held: { settings: AccountSettings; tokens: Tokens } | undefined;

function serviceTokens(settings: AccountSettings, http: Http) {
  const current = held?.settings;
  if (
    held &&
    current &&
    current.baseUrl === settings.baseUrl &&
    current.realm === settings.realm &&
    current.clientId === settings.clientId &&
    current.clientSecret === settings.clientSecret
  ) {
    return held.tokens;
  }
  held = { settings, tokens: tokenSource(settings, http) };
  return held.tokens;
}

async function requestPolicy(env: Env, body?: UpdateSignInSettings) {
  const settings = bridgeSettings(env);
  const http = fetchHttp();
  const tokens = serviceTokens(settings, http);
  const url =
    settings.baseUrl + '/realms/' + encodeURIComponent(settings.realm) + '/lms-sign-in-settings';
  const result = await http({
    method: body ? 'PATCH' : 'GET',
    url,
    headers: {
      authorization: 'Bearer ' + (await tokens.get()),
      'content-type': 'application/json',
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (result.status === 401) {
    tokens.forget();
  }
  checkStatus(result.status, !!body);
  return describePolicy(env, result.body);
}

function checkStatus(status: number, writing: boolean) {
  if (writing && status === 409) {
    throw new ApiError('conflict', 'Reload sign-in settings and try again.');
  }
  if (writing && status === 400) {
    throw new ApiError('validation_failed', 'Invalid sign-in settings.');
  }
  if (status !== 200) {
    throw unavailable();
  }
}

function describePolicy(env: Env, body: unknown) {
  const value = bridgeReply.parse(body);
  const floor = !!env.REQUIRE_ADMIN_MFA && adminMfaRequired(env);
  const mfaRequired = floor || value.mfaRequired;
  const configured = value.version === 0 ? adminMfaRequired(env) : value.adminMfa;
  return {
    ...value,
    editable: true,
    mfaRequired,
    adminMfa: configured || mfaRequired,
  };
}

function bound(org: string) {
  return !!org && org === process.env.LMS_SIGN_IN_ORG_ID?.trim();
}

export async function readSignInSettings(org: string): Promise<SignInSettings> {
  if (!bound(org)) {
    const adminMfa = adminMfaRequired(process.env);
    return {
      password: true,
      emailCode: false,
      google: false,
      sso: false,
      adminMfa,
      available: { emailCode: false, google: false, sso: false },
      mfaRequired: adminMfa,
      editable: false,
      version: 0,
    };
  }
  try {
    return await requestPolicy(process.env);
  } catch {
    throw unavailable();
  }
}

function requireInviteCodes(change: UpdateSignInSettings) {
  if (change.emailCode && !change.password && !change.google && !change.sso) {
    const accounts = accountSettings(process.env);
    if (!accounts.on || !accounts.settings.inviteEmailCode) {
      throw new ApiError('conflict', 'Configure invitation codes before using email codes alone.');
    }
  }
}

function validateChange(current: SignInSettings, change: UpdateSignInSettings) {
  requireInviteCodes(change);
  if (
    change.version !== current.version ||
    (change.adminMfa && !change.password) ||
    (!change.adminMfa && current.mfaRequired) ||
    (['google', 'emailCode', 'sso'] as const).some((key) => change[key] && !current.available[key])
  ) {
    throw new ApiError(
      'conflict',
      'Some sign-in options changed or are unavailable. Reload and try again.',
    );
  }
}

export async function writeSignInSettings(
  org: string,
  change: UpdateSignInSettings,
  verified = false,
): Promise<{ before: SignInSettings; settings: SignInSettings }> {
  if (!bound(org)) {
    throw new ApiError('forbidden', 'This installation manages sign-in separately.');
  }
  const current = await readSignInSettings(org);
  validateChange(current, change);
  if (!current.adminMfa && change.adminMfa && !verified) {
    throw new ApiError(
      'precondition_failed',
      'Sign in with an authenticator code before enabling administrator MFA.',
    );
  }
  try {
    return { before: current, settings: await requestPolicy(process.env, change) };
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw unavailable();
  }
}

export interface InvitePolicy {
  adminMfa: boolean;
  methods?: Pick<SignInSettings, 'emailCode' | 'password'>;
}

/** Read once per invite batch. Never grant privileged access or mint credentials during an outage. */
export async function invitePolicy(org: string): Promise<InvitePolicy> {
  if (!bound(org)) {
    return { adminMfa: adminMfaRequired(process.env) };
  }
  try {
    const { adminMfa, password, emailCode, available } = await readSignInSettings(org);
    return { adminMfa, methods: { password, emailCode: emailCode && available.emailCode } };
  } catch {
    return { adminMfa: true, methods: { emailCode: false, password: false } };
  }
}

export async function effectiveAdminMfa(org: string): Promise<boolean> {
  return (await invitePolicy(org)).adminMfa;
}
