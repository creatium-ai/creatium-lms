import 'server-only';
import { signUpStatus } from '../_api/company-sign-up';

const KEPT_MS = 60_000;
const PATIENCE_MS = 2000;
let kept: { open: boolean; until: number } | null = null;

const tooLong = (): Promise<false> =>
  new Promise((resolve) => setTimeout(() => resolve(false), PATIENCE_MS).unref());

/**
 * Whether a new company can sign up now. No when the API does not say so soon: the page then
 * offers sign-in, and never a button that leads nowhere.
 */
export async function offersSignUp(): Promise<boolean> {
  if (kept && kept.until > Date.now()) {
    return kept.open;
  }
  const open = await Promise.race([signUpStatus().then((status) => status.ok), tooLong()]);
  kept = { open, until: Date.now() + KEPT_MS };
  return open;
}
