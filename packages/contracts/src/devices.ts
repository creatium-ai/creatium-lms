import { z } from 'zod';

function namedZone(timeZone: string) {
  if (!/^[a-z][a-z0-9_+/-]*$/i.test(timeZone)) {
    return false;
  }
  try {
    new Intl.DateTimeFormat('en', { timeZone });
    return true;
  } catch {
    return false;
  }
}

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
  timeZone: z.string().max(128).refine(namedZone, 'Use an IANA time zone'),
});
