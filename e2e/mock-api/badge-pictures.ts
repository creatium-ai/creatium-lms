// The pictures of badges, each by a version of its own. One that was replaced can still be read here.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { BadgePictureBody } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { personaFailure, send, whoCalls } from './people.ts';

const MINE = '/me/badge-pictures/';

const pictures = new Map<string, BadgePictureBody>();

/** What a save says of the picture: none of its own, another, or nothing at all. */
export function pictureAfter(
  before: { version: string } | null,
  given: BadgePictureBody | null | undefined,
): { version: string } | null {
  if (!given) {
    return given === undefined ? before : null;
  }
  const version = randomUUID();
  pictures.set(version, given);
  return { version };
}

export function answerPicture(version: string | undefined): Answer {
  const picture = pictures.get(version ?? '');
  return picture ? { status: 200, body: { version, ...picture } } : failure('not_found');
}

export const isBadgePicturePath = (path: string): boolean => path.startsWith(MINE);

export function answerBadgePicture(
  req: IncomingMessage,
  res: ServerResponse,
  { pathname }: URL,
): void {
  const who = whoCalls(req);
  send(res, 'token' in who ? answerPicture(pathname.slice(MINE.length)) : personaFailure(who));
}
