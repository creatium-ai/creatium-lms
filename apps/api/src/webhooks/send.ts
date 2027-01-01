import { type IncomingMessage } from 'node:http';
import { type WebhookProblem } from '@open-lms/contracts';
import { guardedRequest, type Resolve } from '../lti/guarded-request.js';
import { AddressNotAllowed, type AddressRules } from '../lti/tool-address.js';
import { mayBeSentTo } from './address.js';

const TIMEOUT_MS = 10_000;
const MOST_READ_BYTES = 64 * 1024;

export interface Sending {
  url: string;
  headers: Record<string, string>;
  body: string;
  rules: AddressRules;
  /** For the whole call, from looking up the name to the end of the answer. */
  timeoutMs?: number;
  /** For tests: what looks up the name. */
  resolve?: Resolve;
}

/** The status code the receiver gave, whatever it is, or why there is none. */
export type Sent = { status: number } | { problem: WebhookProblem };

// Some receivers mind when their answer is cut off at once, so a short one is read to its end.
function readAndForget(answer: IncomingMessage): void {
  let read = 0;
  answer
    .on('data', (chunk: Buffer) => {
      read += chunk.length;
      if (read >= MOST_READ_BYTES) {
        answer.destroy();
      }
    })
    // Cut off, here or there. The status code has been given by then.
    .on('error', () => undefined);
}

// No more than this is said: what stood at the address would tell what else is on the network.
function whyNot(error: unknown, signal: AbortSignal): WebhookProblem {
  if (error instanceof AddressNotAllowed) {
    return 'not_allowed';
  }
  return signal.aborted ? 'timed_out' : 'unreachable';
}

/**
 * Posts one webhook, once. It never throws and never follows a redirect: that one is a status code
 * like any other. Each call has a connection of its own, so its address is always checked.
 */
export function sendWebhook(sending: Sending): Promise<Sent> {
  const { url, headers, body, rules, timeoutMs = TIMEOUT_MS, resolve } = sending;
  if (!mayBeSentTo(url, rules)) {
    return Promise.resolve({ problem: 'not_allowed' });
  }
  const signal = AbortSignal.timeout(timeoutMs);
  const options = {
    method: 'POST',
    agent: false,
    signal,
    headers: {
      ...headers,
      'content-type': 'application/json',
      'content-length': Buffer.byteLength(body),
      'user-agent': 'Open-LMS-Webhooks',
    },
  };
  return new Promise((done) => {
    let sent: Sent = { problem: 'unreachable' };
    guardedRequest(new URL(url), rules, options, resolve)
      .on('response', (answer) => {
        sent = { status: answer.statusCode ?? 0 };
        readAndForget(answer);
      })
      .on('error', (error) => {
        sent = 'status' in sent ? sent : { problem: whyNot(error, signal) };
      })
      // Always the last of them, also when there was neither an answer nor an error.
      .on('close', () => done(sent))
      .end(body);
  });
}
