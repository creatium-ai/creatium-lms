import { request as requestHttp, type IncomingMessage } from 'node:http';
import { request as requestHttps } from 'node:https';
import { isIP } from 'node:net';
import { Readable } from 'node:stream';
import { typedNameLookup, type Asker } from '../http/typed-name-lookup.js';
import { AddressNotAllowed, checkedLookup, mayCall, type AddressRules } from './tool-address.js';

/** `who` asks: they take turns with others when the name of the address is looked up. */
type Init = RequestInit & Pick<Asker, 'who' | 'queue'>;
export type Fetch = (input: string | URL | Request, init?: Init) => Promise<Response>;

/** The same `fetch`, for one company. */
export const askedBy =
  (who: string, fetchFn: Fetch, queue: Asker['queue'] = 'general'): Fetch =>
  (input, init) =>
    fetchFn(input, { ...init, who, queue });

const NO_BODY = new Set([204, 205, 304]);
/** The only headers of an answer that anyone here reads. */
const KEPT = ['content-type', 'content-encoding', 'location'] as const;

function headersOf({ headers }: IncomingMessage): Headers {
  const kept = new Headers();
  for (const name of KEPT) {
    const value = headers[name];
    if (value !== undefined) {
      kept.set(name, value);
    }
  }
  return kept;
}

function answerOf(message: IncomingMessage): Response {
  const status = message.statusCode ?? 0;
  const headers = headersOf(message);
  if (NO_BODY.has(status)) {
    message.resume();
    return new Response(null, { status, headers });
  }
  return new Response(Readable.toWeb(message) as ReadableStream, { status, headers });
}

/**
 * `fetch` for an address an admin typed in. Node's own takes no lookup, so it could not keep a
 * name from leading to this server. It only reads, and never follows a redirect: the answer that
 * asks for one is handed back.
 */
export function toolFetch(rules: AddressRules): Fetch {
  // A connection that is kept open was checked by the rules of whoever opened it, and those may
  // allow a private network. So the strict rules never share one.
  const agent = rules.publicOnly ? false : undefined;
  return (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const host = url.hostname.replace(/^\[|\]$/g, '');
    // An address written as numbers is never looked up.
    if (isIP(host) && !mayCall(host, rules)) {
      return Promise.reject(new AddressNotAllowed());
    }
    const signal = init.signal ?? undefined;
    const { who, queue } = init;
    const lookup = checkedLookup(rules, typedNameLookup({ who, queue, signal }));
    const send = url.protocol === 'https:' ? requestHttps : requestHttp;
    const headers = {
      ...Object.fromEntries(new Headers(init.headers)),
      // Unlike fetch, node:http does not unpack a compressed answer.
      'accept-encoding': 'identity',
    };
    return new Promise((resolve, reject) => {
      send(url, { agent, headers, lookup, signal })
        .on('response', (message) => {
          // A status such as 999 is no answer a Response can hold. Thrown from a listener it would
          // end the whole process, so here it only fails this call.
          try {
            resolve(answerOf(message));
          } catch (error) {
            message.destroy();
            reject(error);
          }
        })
        .on('error', reject)
        // An answer that asks to change the protocol is closed with neither of the two above.
        .on('close', () => reject(new Error('the tool closed the connection without an answer')))
        .end();
    });
  };
}
