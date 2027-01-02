import { setImmediate as soon } from 'node:timers/promises';
import { beforeEach, describe, expect, it } from 'vitest';
import { typedNameLookup, type Asker, type Resolve } from '../typed-name-lookup.js';

const FOUND = [{ address: '203.0.113.7', family: 4 }];
let begun: string[];
let end: Map<string, (error?: Error) => void>;

/** A name server that answers a name when the test says so. */
const resolve: Resolve = (name, _options, done) => {
  begun.push(name);
  end.set(name, (error) => done(error ?? null, error ? [] : FOUND));
};
beforeEach(() => {
  begun = [];
  end = new Map();
});

const ask = (name: string, asker?: Asker, by = resolve) =>
  new Promise((give, fail) => {
    typedNameLookup(asker, by)(name, { all: true }, (error, found) =>
      error ? fail(error) : give(found),
    );
  });
const answer = async (name: string, error?: Error) => {
  end.get(name)?.(error);
  await soon();
};

describe('looking up the name of a typed address', () => {
  it('does one at a time, and hands each its own answer', async () => {
    const [one, two] = [ask('one.test'), ask('two.test')];
    expect(begun).toEqual(['one.test']);

    const refused = expect(one).rejects.toThrow('not known');
    await answer('one.test', new Error('not known'));
    await refused;
    expect(begun).toEqual(['one.test', 'two.test']);

    await answer('two.test');
    await expect(two).resolves.toEqual(FOUND);
  });

  it('keeps its place until it has ended, also when nobody waits for it any more', async () => {
    const gone = new AbortController();
    const slow = ask('slow.test', { signal: gone.signal });
    const next = ask('next.test');

    gone.abort();
    await soon();
    expect(begun).toEqual(['slow.test']);

    await answer('slow.test');
    expect(begun).toEqual(['slow.test', 'next.test']);
    await answer('next.test');
    await Promise.all([slow, next]);
  });

  it('waits no longer than its caller, and is not looked up afterwards', async () => {
    const slow = ask('slow.test');
    const late = new AbortController();
    const waiting = ask('late.test', { signal: late.signal });

    late.abort(new Error('the time is over'));
    await expect(waiting).rejects.toThrow('the time is over');
    await expect(ask('later.test', { signal: late.signal })).rejects.toThrow('the time is over');

    await answer('slow.test');
    await slow;
    expect(begun).toEqual(['slow.test']);
  });

  it('takes turns: one of another company comes before the second of the first', async () => {
    const names = ['a1.test', 'a2.test', 'a3.test'];
    const all = names.map((name) => ask(name, { who: 'a' }));
    all.push(ask('b1.test', { who: 'b' }), ask('c1.test', { who: 'c' }));
    all.push(ask('b2.test', { who: 'b' }));

    const order = ['a1.test', 'b1.test', 'c1.test', 'a2.test', 'b2.test', 'a3.test'];
    for (const name of order) {
      expect(begun.at(-1)).toBe(name);
      await answer(name);
    }
    await Promise.all(all);
    expect(begun).toEqual(order);
  });

  it('does an urgent one next, but lets another go between two of them', async () => {
    const all = ['one.test', 'two.test', 'three.test'].map((name) => ask(name, { who: 'a' }));
    for (const name of ['keys-1.test', 'keys-2.test']) {
      all.push(ask(name, { who: 'b', isUrgent: true }));
    }
    const order = ['one.test', 'keys-1.test', 'two.test', 'keys-2.test', 'three.test'];
    for (const name of order) {
      expect(begun.at(-1)).toBe(name);
      await answer(name);
    }
    await Promise.all(all);
    expect(begun).toEqual(order);
  });

  it('goes on after a lookup that could not even begin', async () => {
    const broken = () => {
      throw new Error('no name server');
    };
    await expect(ask('one.test', {}, broken)).rejects.toThrow('no name server');

    const next = ask('two.test');
    await soon();
    await answer('two.test');
    await expect(next).resolves.toEqual(FOUND);
  });
});
