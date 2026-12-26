// The captions of uploaded videos: the same paths, statuses and error codes as the real API, which
// alone reads a file with care. Here one is taken when it has an arrow in it.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { CaptionLanguage, type Playback } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { permissionsNow, personaFailure, send, whoCalls } from './people.ts';

const PATH = /^(\/me)?\/videos\/([\w-]+)\/captions(?:\/([\w-]+))?$/;
/** The uploaded video a learner has comes with captions from the start. */
const LEARNERS_VIDEO = '6f6f6f6f-0000-4000-8000-000000000001';
const LEARNERS_LANGUAGES = ['de', 'en'] as const;
const VTT = `WEBVTT

00:00:00.000 --> 00:00:30.000
Set the ladder on firm, level ground.

00:00:30.000 --> 00:01:00.000
Face it, and keep three points of contact.
`;

/** By the caller's token and the video, so that every test has its own. */
const kept = new Map<string, Set<string>>();

function languagesOf(token: string, videoId: string): Set<string> {
  const key = `${token} ${videoId}`;
  const languages = kept.get(key) ?? new Set<string>();
  kept.set(key, languages);
  return languages;
}

export const captionsPlayed = (videoId: string): Pick<Playback, 'captions'> =>
  videoId === LEARNERS_VIDEO ? { captions: [...LEARNERS_LANGUAGES] } : {};

const listOf = (languages: Set<string>): Answer => ({
  status: 200,
  body: { languages: CaptionLanguage.options.filter((language) => languages.has(language)) },
});

async function change(
  req: IncomingMessage,
  languages: Set<string>,
  language: string,
): Promise<Answer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  if (req.method === 'DELETE') {
    return languages.delete(language) ? listOf(languages) : failure('not_found');
  }
  if (!Buffer.concat(chunks).includes('-->')) {
    return failure('validation_failed', [{ path: 'body.line.1', message: 'mock' }]);
  }
  languages.add(language);
  return listOf(languages);
}

async function answer(req: IncomingMessage, url: URL): Promise<Answer> {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return personaFailure(caller);
  }
  const [, mine, videoId = '', language] = PATH.exec(url.pathname) ?? [];
  if (mine) {
    const isThere = LEARNERS_LANGUAGES.some((one) => one === language);
    return videoId === LEARNERS_VIDEO && isThere
      ? { status: 200, body: { language, vtt: VTT } }
      : failure('not_found');
  }
  if (!permissionsNow(caller.token).includes('courses.manage')) {
    return failure('forbidden');
  }
  const languages = languagesOf(caller.token, videoId);
  return language === undefined ? listOf(languages) : change(req, languages, language);
}

export const isCaptionsPath = (pathname: string): boolean => PATH.test(pathname);

export async function answerCaptions(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  send(res, await answer(req, url));
}
