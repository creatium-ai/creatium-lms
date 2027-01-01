import { mayBeNamed, type AddressRules } from '../lti/tool-address.js';
import { THIS_MACHINE } from '../modules/context/launch-keys.js';

/**
 * Whether a webhook may go to this address, as far as the address itself shows. What its name leads
 * to is only known, and checked, when it is called.
 */
export function mayBeSentTo(address: string, rules: AddressRules): boolean {
  const { protocol, hostname, username, password } = new URL(address);
  if (username !== '' || password !== '') {
    return false;
  }
  if (rules.allowThisMachine && THIS_MACHINE.has(hostname)) {
    return true;
  }
  return protocol === 'https:' && mayBeNamed(hostname, rules);
}
