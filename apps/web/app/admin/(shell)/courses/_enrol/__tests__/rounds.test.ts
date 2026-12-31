import { UnrecognizedActionError } from 'next/dist/client/components/unrecognized-action-error';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeNotice, forgetOldPage, markOld } from '../../../../../_update/old-page';
import {
  canRetry,
  enrolInRounds,
  type Enrolled,
  type EnrolOutcome,
  type SendRound,
} from '../rounds';

const ids = (count: number) => Array.from({ length: count }, (_, at) => `person-${at}`);
const all =
  (outcome: EnrolOutcome): SendRound =>
  async (round) =>
    round.map((userId) => ({ userId, outcome }));
const count = (results: Enrolled[] | null, outcome: EnrolOutcome) =>
  results?.filter((result) => result.outcome === outcome).length;

/** As a page from before an update hears it: the notice opens, and no answer comes. */
const refusedAsOld: SendRound = async () => {
  markOld();
  throw new UnrecognizedActionError('no such action');
};

afterEach(forgetOldPage);

describe('enrolling many people', () => {
  it('sends ten at a time, one round after another, and says how far it is', async () => {
    const send = vi.fn(all('enrolled'));
    const progress: number[] = [];
    const results = await enrolInRounds(ids(23), send, (done) => progress.push(done));
    expect(send.mock.calls.map(([round]) => round.length)).toEqual([10, 10, 3]);
    expect(progress).toEqual([10, 20, 23]);
    expect(results?.map(({ userId }) => userId)).toEqual(ids(23));
  });

  it('keeps the other rounds when one gets no answer', async () => {
    const send = vi.fn(all('enrolled')).mockRejectedValueOnce(new Error('network'));
    const results = await enrolInRounds(ids(15), send, () => undefined);
    expect([count(results, 'enrolment_unconfirmed'), count(results, 'enrolled')]).toEqual([10, 5]);
  });

  it('keeps a lost reply uncertain when another request opened the notice', async () => {
    const send = vi.fn(all('enrolled')).mockImplementationOnce(async () => {
      markOld();
      throw new Error('network');
    });
    const results = await enrolInRounds(ids(15), send, () => undefined);
    expect([count(results, 'enrolment_unconfirmed'), count(results, 'enrolled')]).toEqual([10, 5]);
  });

  it('recognizes a refused round even if the notice has closed', async () => {
    const send: SendRound = async () => {
      markOld();
      closeNotice();
      throw new UnrecognizedActionError('no such action');
    };
    expect(await enrolInRounds(ids(2), send, () => undefined)).toBeNull();
  });

  it('has nothing to tell when the page is old from the first round on', async () => {
    const send = vi.fn(refusedAsOld);
    expect(await enrolInRounds(ids(25), send, () => undefined)).toBeNull();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('tells who is in when the page turns old on the way, and sends no more', async () => {
    const send = vi.fn(refusedAsOld).mockImplementationOnce(all('enrolled'));
    const results = await enrolInRounds(ids(35), send, () => undefined);
    expect(send).toHaveBeenCalledTimes(2);
    expect([count(results, 'enrolled'), count(results, 'not_enrolled')]).toEqual([10, 25]);
    expect(count(results, 'unreachable')).toBe(0);
    expect(results?.map(({ userId }) => userId)).toEqual(ids(35));
  });

  it('gives an answer even to a person the reply left out', async () => {
    const results = await enrolInRounds(
      ids(2),
      async () => [],
      () => undefined,
    );
    expect(count(results, 'enrolment_unconfirmed')).toBe(2);
  });

  it('stops asking once the person enrolling may no longer do it', async () => {
    const send = vi.fn(all('forbidden'));
    const results = await enrolInRounds(ids(30), send, () => undefined);
    expect(send).toHaveBeenCalledTimes(1);
    expect(count(results, 'forbidden')).toBe(30);
  });

  it('offers another try only where it can end differently', () => {
    const retried = (['unreachable', 'failed', 'deactivated', 'gone', 'forbidden'] as const).filter(
      (outcome) => canRetry({ userId: 'x', outcome }),
    );
    expect(retried).toEqual(['unreachable', 'failed', 'deactivated']);
  });
});
