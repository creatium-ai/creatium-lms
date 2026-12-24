import { isIP } from 'node:net';
import { isPrivateAddress } from '../config.js';

// Only the private web service forwards an address. Never trust an arbitrary chain of proxies.
export function clientAddress(peer: string, forwarded?: string): string {
  return forwarded && isIP(forwarded) && isPrivateAddress(peer) ? forwarded : peer;
}
