import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import { accessTokenOf } from '../../_auth/access-cookie';
import { openLmsIn } from '../../_lms/open-cookie';
import {
  sendLesson,
  sendPreview,
  sendVideo,
  type VideoRequest,
  type VideoSource,
  type Viewer,
} from './send-video';

const READS = new Set(['GET', 'HEAD']);
const NOT_ALLOWED = 405;
const ANSWER_LISTENERS = 30;

function rangeOf(req: IncomingMessage): Headers {
  const headers = new Headers();
  for (const name of ['range', 'if-range']) {
    const value = req.headers[name];
    if (typeof value === 'string') {
      headers.set(name, value);
    }
  }
  return headers;
}

/**
 * Answers a player over the plain Node response. A route handler cannot do it: Next drops the
 * length of the answer there, and Safari on an iPhone may not play a part without one.
 */
async function answerWith(
  req: IncomingMessage,
  res: ServerResponse,
  send: (asked: VideoRequest) => Promise<Response>,
): Promise<void> {
  const method = req.method ?? '';
  if (!READS.has(method)) {
    res.writeHead(NOT_ALLOWED, { allow: 'GET, HEAD' }).end();
    return;
  }
  // Next and the pipeline below listen to one answer more than ten times: no leak, no warning.
  res.setMaxListeners(ANSWER_LISTENERS);
  const left = new AbortController();
  res.once('close', () => left.abort());
  const asked = { method, headers: rangeOf(req), signal: left.signal };
  const answer = await send(asked);
  res.writeHead(answer.status, Object.fromEntries(answer.headers));
  if (answer.body === null) {
    res.end();
    return;
  }
  try {
    await pipeline(Readable.fromWeb(answer.body as ReadableStream), res);
  } catch {
    // The learner left or moved in the video, or the API stopped: the player asks again.
  }
}

/** Answers the player of a launch: the token in the address is enough. */
export const answerVideo = (
  req: IncomingMessage,
  res: ServerResponse,
  token: string,
  source?: VideoSource,
): Promise<void> => answerWith(req, res, (asked) => sendVideo(asked, token, source));

type WithCookies = IncomingMessage & { cookies: Partial<Record<string, string>> };

function viewerOf({ cookies }: WithCookies): Viewer {
  const get = (name: string) => {
    const value = cookies[name];
    return value === undefined ? undefined : { value };
  };
  return { signIn: accessTokenOf({ get }), lms: openLmsIn({ get }) };
}

/** Answers the still picture of a video, for whoever these cookies say is signed in. */
export const answerPreview = (
  req: WithCookies,
  res: ServerResponse,
  courseId: string,
  source?: VideoSource,
): Promise<void> =>
  answerWith(req, res, (asked) => sendPreview(asked, courseId, viewerOf(req), source));

/** Answers an author's player: the sign-in is asked for with every part, as no token is in it. */
export const answerLesson = (
  req: WithCookies,
  res: ServerResponse,
  at: { courseId: string; itemId: string },
  source?: VideoSource,
): Promise<void> => answerWith(req, res, (asked) => sendLesson(asked, at, viewerOf(req), source));
