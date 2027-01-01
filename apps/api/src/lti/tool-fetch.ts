import { request as requestHttp, type IncomingMessage } from 'node:http';
import { request as requestHttps } from 'node:https';
import { isIP } from 'node:net';
import { Readable } from 'node:stream';
import { AddressNotAllowed, checkedLookup, mayCall, type AddressRules } from './tool-address.js';

export type Fetch = typeof fetch;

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
 * name from leading to this server. It never follows a redirect: the answer that asks for one is
 * handed back. A body is sent when it is text, and nothing else is.
 */
export function toolFetch(rules: AddressRules): Fetch {
  const lookup = checkedLookup(rules);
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
    const send = url.protocol === 'https:' ? requestHttps : requestHttp;
    const headers = {
      ...Object.fromEntries(new Headers(init.headers)),
      // Unlike fetch, node:http does not unpack a compressed answer.
      'accept-encoding': 'identity',
    };
    const { method, body, signal } = init;
    return new Promise((resolve, reject) => {
      send(url, { agent, headers, lookup, method, signal: signal ?? undefined })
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
        .end(typeof body === 'string' ? body : undefined);
    });
  };
}
