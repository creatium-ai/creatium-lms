import { createHmac, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingHttpHeaders, type OutgoingHttpHeaders } from 'node:http';
import { type AddressInfo } from 'node:net';

interface Got {
  headers: IncomingHttpHeaders;
  body: string;
}

export interface Receiver {
  url: string;
  got: Got[];
  answerWith: (status: number, headers?: OutgoingHttpHeaders) => void;
  close: () => Promise<void>;
}

/** The server of a company that is told of things, on this machine. */
export async function openReceiver(): Promise<Receiver> {
  const got: Got[] = [];
  let answer: [number, OutgoingHttpHeaders] = [204, {}];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      got.push({ headers: req.headers, body: Buffer.concat(chunks).toString('utf8') });
      res.writeHead(...answer).end();
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/lms`,
    got,
    answerWith: (status, headers = {}) => {
      answer = [status, headers];
    },
    close: () => new Promise((done) => server.close(() => done())),
  };
}

const TOLERANCE_SECONDS = 5 * 60;

/**
 * What a receiver does, written from the text of Standard Webhooks and with nothing of the sender:
 * whether one of the signatures was made with this secret, and lately.
 */
export function isSignedWith({ headers, body }: Got, secret: string): boolean {
  const id = String(headers['webhook-id']);
  const timestamp = String(headers['webhook-timestamp']);
  const key = Buffer.from(secret.replace('whsec_', ''), 'base64');
  const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest();
  const isLate = Math.abs(Date.now() / 1000 - Number(timestamp)) > TOLERANCE_SECONDS;
  const signatures = String(headers['webhook-signature']).split(' ');
  return signatures.some((one) => {
    const [version, value] = one.split(',');
    const given = Buffer.from(value ?? '', 'base64');
    const fits = given.length === expected.length && timingSafeEqual(given, expected);
    return !isLate && version === 'v1' && fits;
  });
}
