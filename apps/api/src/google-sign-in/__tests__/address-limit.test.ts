import { expect, it } from 'vitest';
import { limitPerNetwork } from '../start.js';

it('counts an IPv6 network once, whichever of its addresses is used', () => {
  const limit = limitPerNetwork(1);
  limit('2001:db8:1:2::1');
  expect(() => limit('2001:db8:1:2::2')).toThrow('Too many requests');
  expect(() => limit('2001:db8:1:3::1')).not.toThrow();
});
