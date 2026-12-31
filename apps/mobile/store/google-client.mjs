import { Buffer } from 'node:buffer';
import { createSign } from 'node:crypto';
import { URLSearchParams } from 'node:url';

const SCOPE = 'https://www.googleapis.com/auth/androidpublisher';
const HOUR = 3600;
/** The address the signed request is made out to. It is never read from the key file. */
const AUDIENCE = 'https://oauth2.googleapis.com/token';
export const GOOGLE = { token: AUDIENCE, api: 'https://androidpublisher.googleapis.com' };

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** What Google answered, in its own words. Never the key or the token. */
export class GoogleError extends Error {
  constructor(status, message) {
    super(`Google Play answered ${status}: ${message}`);
    this.status = status;
  }
}

async function answerOf(response) {
  if (response.status === 204) {
    return;
  }
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    if (response.ok) {
      throw new GoogleError(response.status, 'Invalid JSON response.');
    }
  }
  if (!response.ok) {
    const said = body?.error?.message ?? body?.error_description ?? 'no reason given';
    throw new GoogleError(response.status, said);
  }
  return body;
}

function signedRequest(key, now) {
  const head = encode({ alg: 'RS256', typ: 'JWT' });
  const claims = { iss: key.client_email, scope: SCOPE, aud: AUDIENCE, iat: now, exp: now + HOUR };
  const words = `${head}.${encode(claims)}`;
  return `${words}.${createSign('RSA-SHA256').update(words).sign(key.private_key, 'base64url')}`;
}

export function readKey(text) {
  let key = null;
  try {
    key = JSON.parse(text ?? '');
  } catch {
    key = null;
  }
  if (!key?.client_email || !key.private_key) {
    throw new Error('GOOGLE_PLAY_KEY is not the JSON key of a Google service account.');
  }
  return key;
}

/** Signs in with the company's own key and answers how to call Google Play for its app. */
export async function connect({ key, appId, at = GOOGLE, now = Math.floor(Date.now() / 1000) }) {
  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion: signedRequest(key, now),
  });
  const { access_token: token } = await answerOf(
    await globalThis.fetch(at.token, { method: 'POST', body }),
  );
  const app = `androidpublisher/v3/applications/${encodeURIComponent(appId)}/edits`;
  const send = async (url, method, content, type) =>
    answerOf(
      await globalThis.fetch(url, {
        method,
        headers: { authorization: `Bearer ${token}`, ...(type && { 'content-type': type }) },
        body: content,
      }),
    );
  return {
    json: (method, path, value) =>
      send(
        `${at.api}/${app}${path}`,
        method,
        value && JSON.stringify(value),
        value && 'application/json',
      ),
    file: (path, bytes, type) =>
      send(`${at.api}/upload/${app}${path}?uploadType=media`, 'POST', bytes, type),
  };
}
