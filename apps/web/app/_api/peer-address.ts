import { isIP } from 'node:net';

const HEADER = 'x-forwarded-for';

/**
 * Where a request without a sign-in came from, for the API to limit by. The edge proxy replaces or
 * appends the peer's address, so any earlier entries are not to be trusted.
 */
export function peerAddress(headers: Pick<Headers, 'get'>): Record<string, string> {
  const address = headers.get(HEADER)?.split(',').at(-1)?.trim();
  return address && isIP(address) ? { [HEADER]: address } : {};
}
