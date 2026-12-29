import type { IncomingMessage, ServerResponse } from 'node:http';
import { answerWith, askerOf, type AskedWithCookies } from './answer-with';
import { sendPreview, sendVideo, type Previewed, type VideoSource } from './send-video';

/** Answers the player of a launch: the token in the address is enough. */
export const answerVideo = (
  req: IncomingMessage,
  res: ServerResponse,
  token: string,
  source?: VideoSource,
): Promise<void> => answerWith(req, res, (asked) => sendVideo(asked, token, source));

/** Answers the still picture of a video, for whoever these cookies say is signed in. */
export const answerPreview = (
  req: AskedWithCookies,
  res: ServerResponse,
  previewed: Previewed,
  source?: VideoSource,
): Promise<void> =>
  answerWith(req, res, (asked) => sendPreview(asked, previewed, askerOf(req), source));
