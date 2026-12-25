import { afterEach, describe, expect, it, vi } from 'vitest';
import { farEnd } from '../../../__tests__/result-sender.js';
import {
  PAUSE_MS,
  resultSenders,
  startResultSenders,
  UNKNOWN_KEY_MS,
  type ResultSenders,
} from '../result-senders.js';

const COACH = 'https://coach.example.test';
const sendersOf = (value?: string) => [...resultSenders({ LAUNCH_RESULT_SENDERS: value }).keys()];

describe('LAUNCH_RESULT_SENDERS', () => {
  it.each([undefined, '', ' , '])('trusts nobody when it is %o', (value) => {
    expect(sendersOf(value)).toEqual([]);
  });

  it('is a list of origins, each with the address of its keys if they are elsewhere', () => {
    const value = `${COACH}=https://api.example.test/keys?a=b, http://localhost:3000`;
    expect(sendersOf(value)).toEqual([COACH, 'http://localhost:3000']);
  });

  it.each([
    'coach.example.test',
    'http://coach.example.test',
    `${COACH}/session`,
    `${COACH}=http://api.example.test/keys`,
    `${COACH}=`,
    'https://me:secret@coach.example.test',
  ])('refuses %s without repeating it, and takes no scores', (value) => {
    const lines: string[] = [];
    const senders = startResultSenders({ LAUNCH_RESULT_SENDERS: value }, true, (l) =>
      lines.push(l),
    );
    expect(senders.size).toBe(0);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('LAUNCH_RESULT_SENDERS');
    expect(lines[0]).not.toContain(value);
  });

  it('says so when nothing signs the launches', () => {
    const lines: string[] = [];
    startResultSenders({ LAUNCH_RESULT_SENDERS: COACH }, false, (l) => lines.push(l));
    startResultSenders({}, false, (l) => lines.push(l));
    expect(lines).toEqual([expect.stringContaining('CONTEXT_LAUNCH_SIGNING_KEY')]);
  });

  it('reads the keys at the address given', async () => {
    const far = await farEnd(COACH, `${COACH}=https://api.example.test/keys`);
    await far.senders.get(COACH)?.({ alg: 'ES256', kid: 'far-end-1' }, {} as never);
    expect(far.asked).toEqual(['https://api.example.test/keys']);
  });
});

describe('how often the keys of a sender are read', () => {
  afterEach(() => void vi.useRealTimers());

  const ask = (keys: ResultSenders, kid: string) =>
    Promise.resolve(keys.get(COACH)?.({ alg: 'ES256', kid }, {} as never)).catch(() => 'no key');

  it('is once a minute for key ids they do not hold', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { senders, asked } = await farEnd(COACH);
    for (const kid of ['far-end-1', 'new-1', 'new-2', 'new-3']) {
      await ask(senders, kid);
    }
    expect(asked).toHaveLength(1);
    vi.setSystemTime(Date.now() + UNKNOWN_KEY_MS);
    for (const kid of ['new-1', 'new-2', 'far-end-1']) {
      await ask(senders, kid);
    }
    expect(asked).toHaveLength(2);
  });

  it('has a pause between two reads', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    let reads = 0;
    const senders = resultSenders({ LAUNCH_RESULT_SENDERS: COACH }, async () => {
      reads += 1;
      return new Response('down', { status: 503 });
    });
    await ask(senders, 'a');
    await ask(senders, 'a');
    expect(reads).toBe(1);
    vi.setSystemTime(Date.now() + PAUSE_MS);
    await ask(senders, 'a');
    expect(reads).toBe(2);
  });
});
