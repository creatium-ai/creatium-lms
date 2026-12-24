import { describe, expect, it } from 'vitest';
import { MOVE_REFUSED } from '../refusals.js';

describe('what the admin is told when a move is refused', () => {
  it.each(Object.entries(MOVE_REFUSED))('says it in a sentence for %s', (_status, refusal) => {
    const { status, message } = refusal();
    expect(status).toBe(409);
    expect(message).toMatch(/^[A-Z].+\.$/);
    expect(message).not.toMatch(/_|slug|constraint/);
  });
});
