import { type Log } from '../http/request-context.js';
import { type Resolve } from '../lti/guarded-request.js';
import { type AddressRules } from '../lti/tool-address.js';
import { INSTALL_KEY_VAR, type Env } from '../modules/secrets/install-key.js';
import { type SecretBox } from '../modules/secrets/secret-box.js';

/** What the routes, and whatever sends webhooks, need. */
export interface Webhooks {
  /** Seals and opens the secrets that sign them. */
  box: SecretBox;
  rules: AddressRules;
  /** For tests: what looks up the name of a receiver. */
  resolve?: Resolve;
}

export interface LoadedWebhooks {
  on?: Webhooks;
  /** Asked for, but there is no key to seal a secret with: they stay off until it is set. */
  broken: boolean;
}

/** Off unless WEBHOOKS_ENABLED is exactly `true`, so a typo cannot let anything out. */
export function loadWebhooks(env: Env, box: SecretBox | undefined, log: Log): LoadedWebhooks {
  if (env.WEBHOOKS_ENABLED !== 'true') {
    return { broken: false };
  }
  if (!box) {
    const msg = `WEBHOOKS_ENABLED needs ${INSTALL_KEY_VAR}. Webhooks are off until it is set.`;
    log({ level: 'error', msg });
    return { broken: true };
  }
  log({ level: 'info', msg: 'webhooks on' });
  const allowThisMachine = env.WEBHOOKS_ALLOW_THIS_MACHINE === 'true';
  return { on: { box, rules: { allowThisMachine } }, broken: false };
}
