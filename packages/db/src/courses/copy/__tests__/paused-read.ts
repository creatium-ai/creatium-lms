import { type Transaction } from '../../../audit.js';

/** The query as it is, run only after `first`. */
const after = (query: object, first: () => Promise<unknown>): object =>
  new Proxy(query, {
    get(target, key) {
      if (key === 'then') {
        return (done: () => void, failed: () => void) =>
          first()
            .then(() => target)
            .then(done, failed);
      }
      const value: unknown = Reflect.get(target, key);
      return typeof value === 'function'
        ? (...args: unknown[]) => after(value.apply(target, args) as object, first)
        : value;
    },
  });

/** A connection on which `meanwhile` happens between the first read and the second. */
export function pausedBeforeSecondRead(
  on: Pick<Transaction, 'select'>,
  meanwhile: () => Promise<unknown>,
): Transaction {
  let reads = 0;
  const select = (...args: Parameters<Transaction['select']>) => {
    const query = on.select(...args);
    reads += 1;
    return reads === 2 ? after(query, meanwhile) : query;
  };
  return { select } as unknown as Transaction;
}
