import 'server-only';
import { signUpStatus } from '../_api/company-sign-up';

const KEPT_MS = 60_000;
const PATIENCE_MS = 2000;
let kept: { open: boolean; until: number } | null = null;

const tooLong = (): Promise<false> =>
  new Promise((resolve) => setTimeout(() => resolve(false), PATIENCE_MS).unref());

async function ask(): Promise<boolean> {
  const open = await Promise.race([signUpStatus().then((status) => status.ok), tooLong()]);
  kept = { open, until: Date.now() + KEPT_MS };
  return open;
}

/**
 * Whether a new company can sign up now. No when the API does not say so soon: the page then
 * offers sign-in, and never a button that leads nowhere. Only the first visitor waits for the
 * answer. An old one is used once more while a new one is on its way.
 */
export async function offersSignUp(): Promise<boolean> {
  if (!kept) {
    return ask();
  }
  if (kept.until <= Date.now()) {
    kept.until = Date.now() + KEPT_MS;
    void ask();
  }
  return kept.open;
}
