import { CompanySignUpBody, CompanySignUpResponse } from '@open-lms/contracts';

const KEY = 'lms_sign_up';
/** What was typed on the first screen, and which request the code belongs to. */
const Kept = CompanySignUpBody.extend(CompanySignUpResponse.shape);
type Kept = Pick<ReturnType<typeof Kept.parse>, 'id' | 'name' | 'email' | 'slug'>;

/** For this tab only, so a reload stays on the code. Never a code, a proof or a password. */
export function keepSignUp({ id, name, email, slug }: Kept): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ id, name, email, slug }));
  } catch {
    // A browser that keeps nothing starts again after a reload, as before.
  }
}

export function keptSignUp(): Kept | undefined {
  try {
    return Kept.safeParse(JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null')).data;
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
