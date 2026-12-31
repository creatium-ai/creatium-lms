import { sign } from 'node:crypto';
import { jsonWithin } from '@open-lms/connectors/read-answer';
import { z } from 'zod';
import type { PushSettings } from './settings.js';

const oauth = 'https://oauth2.googleapis.com/token';
const messaging = 'https://fcm.googleapis.com';
const scope = 'https://www.googleapis.com/auth/firebase.messaging';
const post = 'POST';
const credentials = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive(),
});
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

function assertion({ email, key }: PushSettings) {
  const header = encode({ alg: 'RS256', typ: 'JWT' });
  const iat = Math.floor(Date.now() / 1000);
  const claims = encode({ iss: email, aud: oauth, scope, iat, exp: iat + 3600 });
  const input = header + '.' + claims;
  return input + '.' + sign('RSA-SHA256', Buffer.from(input), key).toString('base64url');
}

async function exchange(settings: PushSettings, request: typeof fetch, address: string) {
  const signal = AbortSignal.timeout(5000);
  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion: assertion(settings),
  });
  const start = Date.now();
  const res = await request(address, { method: post, redirect: 'error', body, signal });
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error('Google sign-in failed');
  }
  const data = credentials.parse(await jsonWithin(res, { most: 65536, signal }));
  return { token: data.access_token, refresh: start + (data.expires_in - 60) * 1000 };
}

const invalid = 'INVALID_ARGUMENT';
const refusal = z.object({
  error: z.object({
    status: z.string().optional(),
    message: z.string().optional(),
    details: z
      .array(
        z.object({
          errorCode: z.string().optional(),
          fieldViolations: z.array(z.object({ field: z.string() })).optional(),
        }),
      )
      .optional(),
  }),
});

function refused(answer: unknown) {
  const { error } = refusal.parse(answer);
  const details = error.details ?? [];
  const gone = 'UNREGISTERED';
  if (error.status === gone || details.some((d) => d.errorCode === gone)) {
    return true;
  }
  const fields = details.flatMap((detail) => detail.fieldViolations ?? []);
  if (fields.length) {
    return fields.some(({ field }) => field === 'message.token');
  }
  return (
    details.some((d) => d.errorCode === invalid) ||
    (error.status === invalid && /registration token/i.test(error.message ?? ''))
  );
}

const holdSeconds = 1200;

interface Transport {
  request?: typeof fetch;
  authUrl?: string;
  origin?: string;
}

export function fcmClient(settings: PushSettings, transport: Transport = {}) {
  const { request = fetch, authUrl = oauth, origin = messaging } = transport;
  const url = `${origin}/v1/projects/${settings.project}/messages:send`;
  let cached: Awaited<ReturnType<typeof exchange>> | undefined;
  async function authorize() {
    if (!cached || cached.refresh <= Date.now()) {
      cached = await exchange(settings, request, authUrl);
    }
    const used = cached;
    const headers = { Authorization: 'Bearer ' + used.token, 'Content-Type': 'application/json' };
    return async (token: string, title: string) => {
      const signal = AbortSignal.timeout(5000);
      const data = { path: '/learner/notifications' };
      // A phone that is off gets it within 20 minutes, or finds it in the list later.
      const ends = String(Math.floor(Date.now() / 1000) + holdSeconds);
      const android = { ttl: `${holdSeconds}s` };
      const apns = { headers: { 'apns-expiration': ends } };
      const message = { token, notification: { title }, data, android, apns };
      const body = JSON.stringify({ message });
      const res = await request(url, { method: post, redirect: 'error', headers, body, signal });
      if (res.status === 400 || res.status === 404) {
        return refused(await jsonWithin(res, { most: 65536, signal })) ? 'remove' : 'failed';
      }
      if (res.status === 401 && cached === used) {
        // Google took this sign-in back before its time. The next round gets a new one.
        cached = undefined;
      }
      await res.body?.cancel();
      return res.ok ? 'sent' : 'failed';
    };
  }
  return authorize;
}

export type Authorize = ReturnType<typeof fcmClient>;
