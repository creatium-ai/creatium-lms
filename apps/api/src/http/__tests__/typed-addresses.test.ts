import { lookup } from 'node:dns';
import { setImmediate as soon } from 'node:timers/promises';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { askedBy, toolFetch } from '../../lti/tool-fetch.js';
import { toolKeys } from '../../lti/tool-keys.js';
import { guardedSocket } from '../../mail/guarded-socket.js';
import { send } from '../../move-in/send.js';

/** Like Node's own: two names at a time, and the rest wait, whoever asks. */
const names = vi.hoisted(() => {
  const PLACES = 2;
  const waiting: { name: string; done: (error: Error) => void }[] = [];
  const underWay = new Map<string, (error: Error) => void>();
  const begin = () => {
    while (underWay.size < PLACES && waiting.length > 0) {
      const [{ name, done }] = waiting.splice(0, 1);
      underWay.set(name, done);
    }
  };
  return {
    underWay: () => [...underWay.keys()],
    end(name: string) {
      const done = underWay.get(name);
      underWay.delete(name);
      begin();
      done?.(new Error('not known'));
    },
    lookup(name: string, _options: object, done: (error: Error) => void) {
      waiting.push({ name, done });
      begin();
    },
  };
});
vi.mock('node:dns', () => ({ lookup: names.lookup }));

const RULES = { allowThisMachine: false };
const MANY = Array.from({ length: 8 }, (_, at) => `https://sheet-${at}.example.test/`);
const own = 'database.example.test';
const nothing = () => undefined;
const plainCall = () => lookup(own, { all: true }, nothing);

function askForKeys(organisationId: string, name: string) {
  const tool = { id: name, organisationId, jwksUrl: `https://${name}/jwks`, publicJwk: null };
  const token = { payload: '', signature: '' };
  const keys = Promise.resolve(toolKeys(toolFetch(RULES))(tool)({ alg: 'RS256' }, token));
  keys.catch(nothing);
  return keys;
}

const CALLS: Record<string, (signal: AbortSignal) => void> = {
  'a website or a tool': (signal) => {
    const fetchOne = askedBy('a', toolFetch(RULES));
    MANY.forEach((url) => fetchOne(url, { signal }).catch(nothing));
  },
  'a mail server': () => {
    const open = guardedSocket();
    MANY.forEach((url) =>
      open({ host: new URL(url).host, port: 25, connectionTimeout: 50 }, nothing),
    );
  },
  'an old LMS': (signal) => {
    const sending = { rules: RULES, silentMs: 50, signal };
    MANY.forEach((url) => send(new URL(url), {}, sending).catch(nothing));
  },
};

afterEach(async () => {
  while (names.underWay().length > 0) {
    names.underWay().forEach(names.end);
    await soon();
  }
});

describe('the names of addresses that somebody types in', () => {
  it.each(Object.entries(CALLS))('leave a place for any other call: %s', async (_what, begin) => {
    const gone = new AbortController();
    begin(gone.signal);
    await soon();
    plainCall();
    expect(names.underWay()).toEqual(['sheet-0.example.test', own]);
    names.end(own);

    // Nobody waits any more. The one that is under way still has its place, and no other begins.
    gone.abort();
    await new Promise((done) => setTimeout(done, 80));
    plainCall();
    expect(names.underWay()).toEqual(['sheet-0.example.test', own]);
    names.end('sheet-0.example.test');
    await soon();
    expect(names.underWay()).toEqual([own]);
  });

  it('lets the key set of a tool come before the second name of another company', async () => {
    const gone = new AbortController();
    CALLS['a website or a tool'](gone.signal);
    const keys = askForKeys('b', 'typed.example.test');
    await soon();
    expect(names.underWay()).toEqual(['sheet-0.example.test', 'typed.example.test']);

    gone.abort();
    await soon();
    expect(names.underWay()).toEqual(['sheet-0.example.test', 'typed.example.test']);
    names.end('sheet-0.example.test');
    await soon();
    expect(names.underWay()).toEqual(['typed.example.test']);
    names.end('typed.example.test');
    await expect(keys).rejects.toThrow('not known');
  });

  it('gives another company a turn before a second key lookup for the first', async () => {
    const first = askForKeys('a', 'first.test');
    const second = askForKeys('a', 'second.test');
    const other = askForKeys('b', 'other.test');
    for (const name of ['first.test', 'other.test', 'second.test']) {
      await soon();
      expect(names.underWay()).toEqual([name]);
      names.end(name);
    }
    for (const keys of [first, other, second]) {
      await expect(keys).rejects.toThrow('not known');
    }
  });
});
