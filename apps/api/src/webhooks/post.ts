import { type ClientRequest, type IncomingMessage, type RequestOptions } from 'node:http';
import { request as requestHttps } from 'node:https';
import { isIP } from 'node:net';
import { type WebhookFailure } from '@open-lms/contracts';
import {
  AddressNotAllowed,
  checkedLookup,
  mayCall,
  type AddressRules,
} from '../lti/tool-address.js';

const TIMEOUT_MS = 10_000;
/** Everybody here may use the one server, so an address never leads into its own network. */
export const WEBHOOK_RULES: AddressRules = { allowThisMachine: false, publicOnly: true };

export interface Posted {
  /** Left out when it arrived. */
  failure?: WebhookFailure;
  httpStatus?: number;
}
export type Post = (
  url: string,
  message: { headers: Record<string, string>; body: string },
) => Promise<Posted>;

/** An address written as numbers is never looked up, so it is checked by itself. */
export const hostAsNumbers = (url: string): string | undefined => {
  const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
  return isIP(host) ? host : undefined;
};

function outcomeOf(httpStatus: number): Posted {
  if (httpStatus >= 200 && httpStatus < 300) {
    return { httpStatus };
  }
  const redirected = httpStatus >= 300 && httpStatus < 400;
  return { httpStatus, failure: redirected ? 'REDIRECTED' : 'REFUSED' };
}

interface PostSettings {
  rules?: AddressRules;
  timeoutMs?: number;
  /** Stands in for https in tests. */
  request?: (
    url: string,
    options: RequestOptions,
    answer: (message: IncomingMessage) => void,
  ) => ClientRequest;
}

/**
 * Sends one message and reads only the status. The address is checked by the lookup of the
 * connection itself, each time. A redirect is never followed, so it cannot lead anywhere else.
 */
export function webhookPost({
  rules = WEBHOOK_RULES,
  timeoutMs = TIMEOUT_MS,
  request = requestHttps,
}: PostSettings = {}): Post {
  const lookup = checkedLookup(rules);
  return (url, { headers, body }) => {
    const numbers = hostAsNumbers(url);
    if (numbers !== undefined && !mayCall(numbers, rules)) {
      return Promise.resolve({ failure: 'NOT_ALLOWED' });
    }
    return new Promise((resolve) => {
      const signal = AbortSignal.timeout(timeoutMs);
      const length = { 'content-length': String(Buffer.byteLength(body)) };
      // A kept connection was checked by the rules of whoever opened it, so none is shared.
      const options = {
        ...{ method: 'POST', agent: false, lookup, signal },
        headers: { ...headers, ...length },
      };
      request(url, options, (message) => {
        resolve(outcomeOf(message.statusCode ?? 0));
        message.on('error', () => undefined);
        // What it says is not read: it is somebody else's text, and may have no end.
        message.destroy();
      })
        .on('error', (error) =>
          resolve({ failure: error instanceof AddressNotAllowed ? 'NOT_ALLOWED' : 'NO_ANSWER' }),
        )
        .on('close', () => resolve({ failure: 'NO_ANSWER' }))
        .end(body);
    });
  };
}
