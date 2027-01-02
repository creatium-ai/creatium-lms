import { lookup, type LookupAddress, type LookupAllOptions } from 'node:dns';
import { OneAtATime } from './one-at-a-time.js';

type Done = (error: NodeJS.ErrnoException | null, found: LookupAddress[]) => void;
/** The part of `dns.lookup` that is used for a typed address. */
export type Resolve = (name: string, options: LookupAllOptions, done: Done) => void;

export interface Asker {
  /** The company, or what asks. They take turns. */
  who?: string;
  /** Somebody waits for it to sign in, so it goes next, before the names of websites and mail. */
  isUrgent?: boolean;
  /** When it ends, a name that still waits is not looked up any more. */
  signal?: AbortSignal;
}

/** One for every kind of typed address, so one of Node's two places stays free for other calls. */
const LINE = new OneAtATime();

const answerOf = (resolve: Resolve, name: string, options: LookupAllOptions) =>
  new Promise<LookupAddress[]>((give, fail) => {
    resolve(name, options, (error, found) => (error ? fail(error) : give(found)));
  });

/**
 * `dns.lookup` for a name that somebody typed: at most one is under way. A lookup cannot be
 * stopped, so it keeps its place until it finishes, even if the caller has already left.
 */
export const typedNameLookup =
  ({ who = '', signal, isUrgent }: Asker = {}, resolve: Resolve = lookup): Resolve =>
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
    const work = () => {
      signal?.removeEventListener('abort', giveUp);
      const asked = answerOf(resolve, name, options);
      asked.then(
        (found) => done(null, found),
        (error: Error) => done(error, []),
      );
      return asked;
    };
    const leave = LINE.add(who, work, isUrgent);
  };
