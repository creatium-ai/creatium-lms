// The captions of uploaded videos: the same paths, statuses and error codes as the real API, which
// alone reads a file with care. Here one is taken when it has an arrow in it.
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  CaptionLanguage,
  CaptionsSeen,
  type CaptionsList,
  type Playback,
} from '@open-lms/contracts';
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

interface Saved {
  savedAt: string;
  text: string;
}
type Files = Map<CaptionLanguage, Saved>;

/** By the caller's token and the video, so that every test has its own. */
const kept = new Map<string, Files>();
// Each save a minute after the last, so no two have the same time, on the page either.
let clock = Date.parse('2026-05-01T08:00:00.000Z');
const nextTime = (): string => new Date((clock += 60_000)).toISOString();

function filesOf(token: string, videoId: string): Files {
  const key = `${token} ${videoId}`;
  const files: Files = kept.get(key) ?? new Map();
  kept.set(key, files);
  return files;
}

export const captionsPlayed = (videoId: string): Pick<Playback, 'captions'> =>
  videoId === LEARNERS_VIDEO ? { captions: [...LEARNERS_LANGUAGES] } : {};

function listOf(files: Files): Answer {
  const languages = CaptionLanguage.options.filter((language) => files.has(language));
  const times = languages.map((language) => [language, files.get(language)?.savedAt]);
  const body: CaptionsList = { languages, savedAt: Object.fromEntries(times) };
  return { status: 200, body };
}

/** Told of what is not there now, unless what is there is what they ask for (null for nothing). */
function answerToSeen(files: Files, asked: Asked, wanted: string | null): Answer | null {
  const { savedAt } = CaptionsSeen.parse(Object.fromEntries(asked.url.searchParams));
  const now = files.get(asked.language);
  if (savedAt === undefined || savedAt === (now?.savedAt ?? 'none')) {
    return null;
  }
  return (now?.text ?? null) === wanted
    ? listOf(files)
    : failure('conflict', [{ path: 'savedAt', message: 'mock' }]);
}

interface Asked {
  url: URL;
  language: CaptionLanguage;
}

async function change(req: IncomingMessage, files: Files, asked: Asked): Promise<Answer> {
  const { language } = asked;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  if (req.method === 'DELETE') {
    const seen = answerToSeen(files, asked, null);
    return seen ?? (files.delete(language) ? listOf(files) : failure('not_found'));
  }
  const text = Buffer.concat(chunks).toString();
  if (!text.includes('-->')) {
    return failure('validation_failed', [{ path: 'body.line.1', message: 'mock' }]);
  }
  const seen = answerToSeen(files, asked, text);
  if (seen) {
    return seen;
  }
  files.set(language, { savedAt: nextTime(), text });
  return listOf(files);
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
  const files = filesOf(caller.token, videoId);
  return language === undefined
    ? listOf(files)
    : change(req, files, { url, language: CaptionLanguage.parse(language) });
}

export const isCaptionsPath = (pathname: string): boolean => PATH.test(pathname);

export async function answerCaptions(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  send(res, await answer(req, url));
}
