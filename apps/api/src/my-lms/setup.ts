import { type SignUp } from '../company-sign-up/service.js';
import { type Log } from '../http/request-context.js';
import { type Making, type OnLmsMade } from './service.js';
import { accountsShareLms, moreLmsSettings } from './settings.js';

/** Off wherever a company cannot sign itself up or accounts stay in one LMS each, and when a setting of its own cannot be used. */
export function makingSetup(
  signUp: SignUp | undefined,
  onMade: OnLmsMade | undefined,
  log: Log,
): Making | undefined {
  if (!signUp || !accountsShareLms(process.env)) {
    return undefined;
  }
  try {
    return { signUp, more: moreLmsSettings(process.env), onMade };
  } catch (error) {
    log({ level: 'warn', msg: `New LMS is off. ${(error as Error).message}` });
    return undefined;
  }
}
