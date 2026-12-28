import { CompanySignUpBody, CompanySignUpResponse } from '@open-lms/contracts';
import { z } from 'zod';

const KEY = 'lms_sign_up';
/** What was typed on the first screen, and which request the code belongs to. */
const Kept = CompanySignUpBody.extend({
  ...CompanySignUpResponse.shape,
  /** The code was right, so the next step is the password. */
  checked: z.boolean(),
  until: z.number(),
});
type Kept = z.infer<typeof Kept>;
/** The longest a code works, and what takes its place once it was right. */
const KEEP_MS = 15 * 60_000;

/** For this tab only, so a reload stays on the code. Never a code, a proof or a password. */
export function keepSignUp({ id, name, email, slug, checked }: Omit<Kept, 'until'>): void {
  const kept: Kept = { id, name, email, slug, checked, until: Date.now() + KEEP_MS };
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // A browser that keeps nothing starts again after a reload, as before.
  }
}

export function keptSignUp(): Kept | undefined {
  try {
    const kept = Kept.safeParse(JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null')).data;
    return kept && kept.until > Date.now() ? kept : undefined;
  } catch {
    return undefined;
  }
}

export function forgetSignUp(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}
