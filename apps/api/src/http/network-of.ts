import { isIPv6 } from 'node:net';

const GROUPS = 8;
/** How an IPv4 address looks inside an IPv6 one, once a URL has written it down. */
const IPV4_INSIDE = /^::ffff:([\da-f]+):([\da-f]+)$/;

function ipv4Of(high: string, low: string): string {
  const both = [high, low].map((half) => parseInt(half, 16));
  return both.flatMap((half) => [half >> 8, half & 255]).join('.');
}

/**
 * What to count an address as. Whoever has one IPv6 address has the whole /64 around it, and could
 * use another one each time. An IPv4 address counts as itself.
 */
export function networkOf(address: string): string {
  if (!isIPv6(address)) {
    return address;
  }
  const [bare] = address.split('%');
  const short = new URL(`http://[${bare}]`).hostname.slice(1, -1);
  const inside = IPV4_INSIDE.exec(short);
  if (inside) {
    return ipv4Of(inside[1], inside[2]);
  }
  const [start, end = []] = short.split('::').map((part) => part.split(':').filter(Boolean));
  const zeros = Array.from({ length: GROUPS - start.length - end.length }, () => '0');
  return `${[...start, ...zeros, ...end].slice(0, 4).join(':')}::/64`;
}
