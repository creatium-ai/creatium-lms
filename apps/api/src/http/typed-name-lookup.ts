import { lookup, type LookupAddress, type LookupAllOptions } from 'node:dns';
import { OneAtATime } from './one-at-a-time.js';

type Done = (error: NodeJS.ErrnoException | null, found: LookupAddress[]) => void;
/** The part of `dns.lookup` that is used for a typed address. */
export type Resolve = (name: string, options: LookupAllOptions, done: Done) => void;

export interface Asker {
  /** The company, or what asks. They take turns. */
  who?: string;
  /** When it ends, a name that still waits is not looked up any more. */
  signal?: AbortSignal;
}

/** Node looks up two names at a time for the whole process, so one place stays free. */
const LINE = new OneAtATime();

const answerOf = (resolve: Resolve, name: string, options: LookupAllOptions) =>
  new Promise<LookupAddress[]>((give, fail) => {
    resolve(name, options, (error, found) => (error ? fail(error) : give(found)));
  });

/**
 * `dns.lookup` for an address that somebody typed in: at most one is under way, and the rest wait
 * in a line. One that is under way cannot be stopped, so it keeps its place until it has really
 * ended, also when nobody waits for it any more.
 */
export const typedNameLookup =
  ({ who = '', signal }: Asker = {}, resolve: Resolve = lookup): Resolve =>
  (name, options, done) => {
    if (signal?.aborted) {
      done(signal.reason as Error, []);
      return;
    }
    const giveUp = () => {
      leave();
      done(signal?.reason as Error, []);
    };
    signal?.addEventListener('abort', giveUp, { once: true });
    const leave = LINE.add(who, () => {
      signal?.removeEventListener('abort', giveUp);
      const asked = answerOf(resolve, name, options);
      asked.then(
        (found) => done(null, found),
        (error: Error) => done(error, []),
      );
      return asked;
    });
  };
