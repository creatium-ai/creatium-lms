import { createServer, type ServerResponse } from 'node:http';
import { type AddressInfo } from 'node:net';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

const MIB = 1024 * 1024;
/** What the endless answers stop at, so that a reader without a limit fails and does not hang. */
export const LONG_ANSWER_BYTES = 50 * MIB;

/** `slow` sends a byte now and then and never ends. The others are far larger than any real one. */
export type LongAnswer = 'slow' | 'large' | 'large_with_length';

export interface LongAnswers {
  /** The path ends every address, so that a caller may put its own after it. */
  url: (kind: LongAnswer) => string;
  /** How much the last answer sent before the caller closed it. */
  sentBytes: () => number;
  /** Resolves once no answer is being sent any more. */
  allClosed: () => Promise<void>;
  close: () => void;
}

// Memory is cleaned up all the time while it answers: that must not take a time limit with it.
function cleanUpOften(): () => void {
  setFlagsFromString('--expose_gc');
  const timer = setInterval(runInNewContext('gc') as () => void, 50);
  return () => clearInterval(timer);
}

/** What is being sent right now, and how much the last answer has sent. */
interface Sending {
  open: Set<ServerResponse>;
  bytes: number;
}

function sendLarge(res: ServerResponse, sending: Sending): void {
  const part = Buffer.alloc(MIB, ' ');
  while (!res.destroyed && sending.bytes < LONG_ANSWER_BYTES) {
    sending.bytes += part.length;
    if (!res.write(part)) {
      res.once('drain', () => sendLarge(res, sending));
      return;
    }
  }
  res.end();
}

function sendSlowly(res: ServerResponse): void {
  const timer = setInterval(() => res.write(' '), 50);
  res.on('close', () => clearInterval(timer));
}

function answer(url: string, res: ServerResponse, sending: Sending): void {
  sending.bytes = 0;
  sending.open.add(res);
  res.on('close', () => sending.open.delete(res));
  const length = url.startsWith('/large_with_length') && { 'content-length': LONG_ANSWER_BYTES };
  res.writeHead(200, { 'content-type': 'application/json', ...length });
  if (url.startsWith('/slow')) {
    sendSlowly(res);
  } else {
    sendLarge(res, sending);
  }
}

/** A server on this machine whose answers are too long, for testing whoever reads them. */
export async function openLongAnswers(): Promise<LongAnswers> {
  const sending: Sending = { open: new Set(), bytes: 0 };
  const server = createServer((req, res) => {
    req.resume();
    answer(req.url ?? '', res, sending);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const stopCleaning = cleanUpOften();
  const { port } = server.address() as AddressInfo;
  return {
    url: (kind) => `http://localhost:${port}/${kind}`,
    sentBytes: () => sending.bytes,
    allClosed: async () => {
      while (sending.open.size > 0) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    },
    close: () => {
      stopCleaning();
      server.closeAllConnections();
      server.close();
    },
  };
}
