import { describe, expect, it } from 'vitest';
import { type Given, pickReviewer, pickWork, type Taking } from '../pick.js';

const taking = (count: number, reviews: number): Taking & { given: Given[] } => ({
  reviews,
  people: Array.from({ length: count }, (_, at) => ({
    attemptId: `a${at}`,
    handInId: `h${at}`,
    isUndecided: true,
    isReviewed: false,
    isOpen: true,
  })),
  given: [],
});
const gives = (reviewerAttemptId: string, handInId: string, counts = true): Given => ({
  reviewerAttemptId,
  handInId,
  counts,
  isSent: counts,
});

/** Everybody takes work in this order until they gave enough or nothing is left. */
function play(order: readonly number[], all: ReturnType<typeof taking>): void {
  for (const at of order) {
    const handInId = pickWork(all, `a${at}`);
    if (handInId) {
      all.given.push(gives(`a${at}`, handInId));
    }
  }
}

/** The same order on every run: a small generator of numbers. */
function shuffled(numbers: number[], seed: number): number[] {
  let state = seed;
  const next = () => (state = (state * 48271) % 2147483647);
  return numbers
    .map((value) => ({ value, key: next() }))
    .sort((left, right) => left.key - right.key)
    .map(({ value }) => value);
}

describe('work that is given out', () => {
  it('is never their own, and nothing when nobody else handed in', () => {
    expect(pickWork(taking(1, 1), 'a0')).toBeUndefined();
    expect(pickWork(taking(2, 1), 'a0')).toBe('h1');
  });

  it('is never what they had, also when it was taken away', () => {
    const all = taking(3, 2);
    all.given.push(gives('a0', 'h1', false));
    expect(pickWork(all, 'a0')).toBe('h2');
    all.given.push(gives('a0', 'h2'));
    expect(pickWork(all, 'a0')).toBeUndefined();
  });

  it('is not what a trainer decided about, or what has enough reviews', () => {
    const all = taking(4, 1);
    const people = all.people.map((one) => ({ ...one, isUndecided: one.attemptId !== 'a1' }));
    all.given.push(gives('a3', 'h2'));
    expect(pickWork({ ...all, people }, 'a0')).toBe('h3');
  });

  it('goes over the limit only for someone whose own work is done and who still owes', () => {
    const all = taking(3, 1);
    all.given.push(gives('a1', 'h0'), gives('a0', 'h1'), gives('a1', 'h2'));
    expect(pickWork(all, 'a2')).toBeUndefined();
    const people = all.people.map((one) => ({ ...one, isReviewed: true }));
    expect(pickWork({ ...all, people }, 'a2')).toBeDefined();
    expect(pickWork({ ...all, people }, 'a0')).toBeUndefined();
  });

  it('is spread evenly, and nobody is left over in all but a few orders', () => {
    let left = 0;
    for (let seed = 1; seed <= 300; seed += 1) {
      const reviews = 1 + (seed % 3);
      const all = taking(reviews + 2 + (seed % 7), reviews);
      const turns = all.people.flatMap((_, at) => Array.from({ length: reviews }, () => at));
      play(shuffled(turns, seed), all);
      const counts = all.people.map(
        ({ handInId }) => all.given.filter((one) => one.handInId === handInId).length,
      );
      expect(Math.max(...counts)).toBeLessThanOrEqual(reviews);
      left += counts.some((count) => count < reviews) ? 1 : 0;
    }
    // Taking the oldest work first leaves somebody over in about a third of them.
    expect(left).toBeLessThanOrEqual(15);
  });
});

describe('who gets a work when a trainer asks', () => {
  it('is somebody who may, who did not have it, and first who still owes', () => {
    const all = taking(4, 1);
    const people = all.people.map((one) => ({ ...one, isOpen: one.attemptId === 'a3' }));
    expect(pickReviewer({ ...all, people }, 'h0', () => true)).toBe('a3');
    expect(pickReviewer({ ...all, people }, 'h0', (id) => id !== 'a3')).toBe('a1');
    all.given.push(gives('a1', 'h0'), gives('a2', 'h0'), gives('a3', 'h0', false));
    expect(pickReviewer(all, 'h0', () => true)).toBeUndefined();
  });
});
