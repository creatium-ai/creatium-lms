import { lookup, type LookupAddress, type LookupAllOptions } from 'node:dns';
import { OneAtATime } from './one-at-a-time.js';

type Done = (error: NodeJS.ErrnoException | null, found: LookupAddress[]) => void;
/** The part of `dns.lookup` that is used for a typed address. */
export type Resolve = (name: string, options: LookupAllOptions, done: Done) => void;

export interface Asker {
  /** The company, or what asks. They take turns. */
  who?: string;
  /** Token verification has a separate place so a slow website cannot hold it up. */
  queue?: 'general' | 'tool-keys';
  /** When it ends, a name that still waits is not looked up any more. */
  signal?: AbortSignal;
}

/** Ordinary typed addresses use only one of Node's two default lookup slots. */
const LINE = new OneAtATime();
const TOOL_KEYS = new OneAtATime();

const answerOf = (resolve: Resolve, name: string, options: LookupAllOptions) =>
  new Promise<LookupAddress[]>((give, fail) => {
    resolve(name, options, (error, found) => (error ? fail(error) : give(found)));
  });

/**
 * Each queue has at most one lookup under way. A lookup cannot be stopped, so it keeps its place
 * until it finishes, even if the caller has already left.
 */
export const typedNameLookup =
  ({ who = '', signal, queue }: Asker = {}, resolve: Resolve = lookup): Resolve =>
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
    const line = queue === 'tool-keys' ? TOOL_KEYS : LINE;
    const leave = line.add(who, () => {
      signal?.removeEventListener('abort', giveUp);
      const asked = answerOf(resolve, name, options);
      asked.then(
        (found) => done(null, found),
        (error: Error) => done(error, []),
      );
      return asked;
    });
  };
