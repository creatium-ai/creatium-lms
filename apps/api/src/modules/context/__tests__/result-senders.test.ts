import { describe, expect, it } from 'vitest';
import { farEnd } from '../../../__tests__/result-sender.js';
import { resultSenders, startResultSenders } from '../result-senders.js';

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
    const senders = startResultSenders({ LAUNCH_RESULT_SENDERS: value }, (l) => lines.push(l));
    expect(senders.size).toBe(0);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('LAUNCH_RESULT_SENDERS');
    expect(lines[0]).not.toContain(value);
  });

  it('reads the keys at the address given', async () => {
    const far = await farEnd(COACH, `${COACH}=https://api.example.test/keys`);
    await far.senders.get(COACH)?.({ alg: 'ES256', kid: 'far-end-1' }, {} as never);
    expect(far.asked).toEqual(['https://api.example.test/keys']);
  });
});
