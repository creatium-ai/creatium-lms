import { z } from 'zod';
import { TimeZoneName } from './time-zone.js';

const token = z
  .string()
  .min(1)
  .max(4096)
  .regex(/^[!-~]+$/);

export const RemoveDeviceBody = z.strictObject({ token });
export const RegisterDeviceBody = z.strictObject({
  token,
  key: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  platform: z.enum(['android', 'ios']),
  timeZone: TimeZoneName,
});
