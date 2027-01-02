import { request as requestHttp, type IncomingMessage } from 'node:http';
import { request as requestHttps } from 'node:https';
import { isIP } from 'node:net';
import { typedNameLookup } from '../http/typed-name-lookup.js';
import {
  AddressNotAllowed,
  checkedLookup,
  mayCall,
  type AddressRules,
} from '../lti/tool-address.js';

export interface Sending {
  rules: AddressRules;
  signal?: AbortSignal;
  /** An old LMS that says nothing for this long is not there any more. */
  silentMs: number;
  headers?: Record<string, string>;
}

export class Silent extends Error {
  constructor() {
    super('the old LMS stopped answering');
    this.name = 'Silent';
  }
}

/**
 * Posts JSON to an address that a person typed in. The connection itself is refused when the name
 * leads somewhere it may not. A redirect is handed back like any other answer: following it would
 * give the key of the move to somebody else. The certificate has to be valid.
 */
export function send(
  url: URL,
  body: object,
  { rules, signal, silentMs, headers = {} }: Sending,
): Promise<IncomingMessage> {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  // An address written as numbers is never looked up.
  if (isIP(host) && !mayCall(host, rules)) {
    return Promise.reject(new AddressNotAllowed());
  }
  // The silence is only counted once there is a connection, so a wait for the name needs its own end.
  const waits = AbortSignal.any([AbortSignal.timeout(silentMs), ...(signal ? [signal] : [])]);
  const text = Buffer.from(JSON.stringify(body));
  const ask = url.protocol === 'https:' ? requestHttps : requestHttp;
  const options = {
    method: 'POST',
    lookup: checkedLookup(rules, typedNameLookup({ who: 'move-in', signal: waits })),
    signal,
    headers: {
      ...headers,
      'accept-encoding': 'identity',
      'content-type': 'application/json',
      'content-length': String(text.length),
    },
  };
  return new Promise((resolve, reject) => {
    const asked = ask(url, options)
      .on('response', resolve)
      .on('error', reject)
      // An answer that asks to change the protocol is closed with neither of the two above.
      .on('close', () => reject(new Silent()));
    asked.setTimeout(silentMs, () => asked.destroy(new Silent()));
    asked.end(text);
  });
}
