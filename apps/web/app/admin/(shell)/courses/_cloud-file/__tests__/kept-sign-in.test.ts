import { describe, expect, it, vi } from 'vitest';
import { keptSignIn } from '../kept-sign-in';

const start = () => {
  const pick = new AbortController();
  const forget = vi.fn();
  return { pick, forget, kept: keptSignIn(pick.signal, forget) };
};

describe('what is kept for one pick', () => {
  it('is forgotten by its newest word, once the pick is left', () => {
    const { pick, forget, kept } = start();
    kept.hold('state');
    kept.hold('ticket');
    pick.abort();
    expect(forget.mock.calls).toEqual([['ticket']]);
  });

  it('is forgotten when its word comes after that', () => {
    const { pick, forget, kept } = start();
    pick.abort();
    kept.hold('ticket');
    expect(forget.mock.calls).toEqual([['ticket']]);
  });

  it('is left to a copy that took it over', () => {
    const { pick, forget, kept } = start();
    kept.hold('ticket');
    kept.handOver();
    pick.abort();
    expect(forget).not.toHaveBeenCalled();
  });
});
