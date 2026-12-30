import { RegisterDeviceBody, RemoveDeviceBody } from '@open-lms/contracts';
import { registerDevice, removeDevice, type Database } from '@open-lms/db';
import { z } from 'zod';
import { pushSettings } from '../config.js';
import { ApiError } from '../errors.js';
import type { Api } from '../http/route.js';
import { attemptCap } from '../invites/attempts.js';

const mine = {
  path: '/me/devices',
  access: 'signed-in',
  query: z.strictObject({}),
  errors: ['too_many_requests'],
  response: z.undefined(),
  status: 204,
  cacheControl: 'no-store',
} as const;

function deviceLimit() {
  const attempts = attemptCap({ most: 30, windowMs: 60_000 });
  return (id: string) => {
    if (!attempts.take(id)) {
      throw new ApiError('too_many_requests', 'Try again later.', undefined, {
        retryAfterMs: attempts.waitMs(id),
      });
    }
  };
}

export function registerDeviceRoutes(
  api: Api,
  db: () => Database,
  enabled = !!pushSettings(process.env),
) {
  if (!enabled) {
    return;
  }
  api.route({ ...mine, method: 'get', errors: [], handler: () => undefined });
  const check = deviceLimit();
  api.route({
    ...mine,
    method: 'put',
    errors: [...mine.errors, 'conflict'],
    body: RegisterDeviceBody,
    handler: async ({ principal, body }) => {
      check(principal.id);
      const result = await registerDevice(db(), principal, body);
      if (result === 'unknown_zone') {
        throw new ApiError('validation_failed', 'Use a valid device token and IANA time zone.');
      }
      if (result === 'taken') {
        throw new ApiError('conflict', 'Get a new device token and try again.');
      }
      return undefined;
    },
  });
  api.route({
    ...mine,
    method: 'delete',
    body: RemoveDeviceBody,
    handler: async ({ principal, body }) => {
      check(principal.id);
      await removeDevice(db(), principal, body.token);
      return undefined;
    },
  });
}
