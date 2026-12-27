import { type AddSeen } from '../courses/seen.js';

type Part = [number, number];

/**
 * Adds parts in whole seconds. The rule the site uses is `joinStretches` in the contracts, which
 * this package does not depend on; the tests of the API run the two together.
 */
export const showing =
  (...shown: Part[]): AddSeen =>
  (before, length) => {
    const seconds = new Set<number>();
    for (const [from, to] of [...before, ...shown]) {
      for (let at = Math.round(from); at < Math.min(length, Math.round(to)); at += 1) {
        seconds.add(at);
      }
    }
    const stretches: Part[] = [];
    for (const at of [...seconds].sort((a, b) => a - b)) {
      const last = stretches.at(-1);
      if (last?.[1] === at) {
        last[1] = at + 1;
      } else {
        stretches.push([at, at + 1]);
      }
    }
    return { stretches, seconds: seconds.size };
  };
