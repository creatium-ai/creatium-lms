import { z } from 'zod';

type Env = Readonly<Record<string, string | undefined>>;

export interface SupportSettings {
  /** Where requests are emailed. */
  email: string;
}

const Address = z.email().max(320);

/** SUPPORT_EMAIL is where admins' questions go. Without it the LMS has no "Get help". */
export function supportSettings(env: Env): SupportSettings | undefined {
  const email = env.SUPPORT_EMAIL?.trim();
  if (!email) {
    return undefined;
  }
  if (!Address.safeParse(email).success) {
    throw new Error('SUPPORT_EMAIL must be one email address, such as help@example.com, or empty');
  }
  return { email };
}
