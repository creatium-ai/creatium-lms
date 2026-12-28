// The organisation's coach, as its admins set it. Each test keeps its own, for
// everyone who signs in with it.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type {
  AiCoach,
  AiCoachBody,
  AiCoachChange,
  AiCoachPicture,
  PictureBody,
} from '@open-lms/contracts';
import { keyOf } from './brand.ts';
import { BROKEN_REQUEST_ID, PEOPLE } from './personas.ts';

interface Kept {
  values: Required<AiCoachBody>;
  picture: AiCoachPicture | null;
}

const UNCHANGED: Kept = {
  values: { isOn: true, remembers: true, name: null, url: null },
  picture: null,
};
const kept = new Map<string, Kept>();
const PATH = /^\/(me|admin)\/ai-coach(\/picture)?$/;

export const isAiCoachPath = (path: string): boolean => PATH.test(path);

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json', 'x-request-id': BROKEN_REQUEST_ID });
  res.end(JSON.stringify(body));
}

const refuse = (
  res: ServerResponse,
  status: number,
  code: string,
  paths: readonly string[] = [],
): void => {
  const details = paths.map((path) => ({ path, message: `mock ${code}` }));
  const error = { code, message: `mock ${code}`, requestId: BROKEN_REQUEST_ID };
  send(res, status, { error: paths.length > 0 ? { ...error, details } : error });
};

async function bodyOf(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString() || 'null') as unknown;
}

const coachOf = (token: string): Kept => kept.get(keyOf(token)) ?? UNCHANGED;

function sendCoach(res: ServerResponse, token: string): void {
  const { values, picture } = coachOf(token);
  const body: AiCoach = { ...values, picture: picture && { version: picture.version } };
  send(res, 200, body);
}

const isSame = (one: AiCoachBody, other: AiCoachBody): boolean =>
  one.isOn === other.isOn &&
  (one.remembers === undefined || one.remembers === other.remembers) &&
  one.name === other.name &&
  one.url === other.url;

/** Answers whether it was saved: as the API, not when the page showed another picture. */
async function changePicture(
  req: IncomingMessage,
  token: string,
  seen: string | null,
): Promise<boolean> {
  const body = (await bodyOf(req)) as PictureBody | null;
  const now = coachOf(token);
  const isThere = (body?.data ?? null) === (now.picture?.data ?? null);
  if (seen !== null && seen !== (now.picture?.version ?? 'none')) {
    return isThere;
  }
  const picture = body && { ...body, version: randomUUID() };
  kept.set(keyOf(token), { ...now, picture });
  return true;
}

/** Answers whether it was saved: as the API, not when someone else saved since `was` was read. */
async function changeValues(req: IncomingMessage, token: string): Promise<boolean> {
  const { was, ...values } = (await bodyOf(req)) as AiCoachChange;
  const now = coachOf(token);
  const isSaved = !was || isSame(was, now.values) || isSame(values, now.values);
  if (isSaved) {
    const remembers = values.remembers ?? now.values.remembers;
    kept.set(keyOf(token), { ...now, values: { ...values, remembers } });
  }
  return isSaved;
}

async function sendChange(
  req: IncomingMessage,
  res: ServerResponse,
  token: string,
  { pathname, searchParams }: URL,
): Promise<void> {
  const isPicture = pathname.endsWith('/picture');
  const isSaved = isPicture
    ? await changePicture(req, token, searchParams.get('seenPicture'))
    : await changeValues(req, token);
  if (isSaved) {
    sendCoach(res, token);
  } else {
    refuse(res, 409, 'conflict', isPicture ? ['picture'] : []);
  }
}

function permissionsOf(token: string): readonly string[] | null {
  const key = token.replace(/~.*$/, '');
  return Object.hasOwn(PEOPLE, key) ? PEOPLE[key as keyof typeof PEOPLE].permissions : null;
}

export async function answerAiCoach(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '';
  const permissions = permissionsOf(token);
  const [, who, part] = PATH.exec(url.pathname) ?? [];
  if (permissions === null) {
    refuse(res, 401, 'unauthenticated');
  } else if (who === 'admin') {
    if (!permissions.includes('org.manage')) {
      refuse(res, 403, 'forbidden');
      return;
    }
    await sendChange(req, res, token, url);
  } else if (part === undefined) {
    sendCoach(res, token);
  } else {
    const { picture } = coachOf(token);
    if (picture) {
      send(res, 200, picture);
    } else {
      refuse(res, 404, 'not_found');
    }
  }
}
