import type { ClientResult } from '../_client/learner-api';
import { answerOrder } from '../_player/answer-order';

export type Change<T> = (now: T) => T;

/** Reads something that also changes by the answers to other calls, such as a save. */
export interface Readings<T> {
  /** Tells the reads under way what came meanwhile. */
  came(change: Change<T>): void;
  /** Null when a later read has answered already. */
  ask(read: () => Promise<ClientResult<T>>): Promise<ClientResult<T> | null>;
}

/**
 * A read that was asked for before a save was answered may say less of what was saved, and more of
 * all the rest. So what came meanwhile is put on top of its answer. To read again instead would
 * never end while saves come faster than reads.
 */
export function createReadings<T>(): Readings<T> {
  const order = answerOrder();
  const underWay = new Set<Change<T>[]>();
  return {
    came: (change) => underWay.forEach((meanwhile) => meanwhile.push(change)),
    async ask(read) {
      const isLatest = order.ask();
      const meanwhile: Change<T>[] = [];
      underWay.add(meanwhile);
      const answer = await read();
      underWay.delete(meanwhile);
      if (!isLatest()) {
        return null;
      }
      return answer.ok
        ? { ok: true, data: meanwhile.reduce((now, change) => change(now), answer.data) }
        : answer;
    },
  };
}
