import { expect, it } from 'vitest';
import { limitTries } from '../from-new-lms.js';

it('counts an IPv6 network once, whichever of its addresses is used', () => {
  const slowDown = limitTries(1);
  slowDown('2001:db8:1:2::1');
  expect(() => slowDown('2001:db8:1:2::2')).toThrow('Too many tries');
  expect(() => slowDown('2001:db8:1:3::1')).not.toThrow();
});
