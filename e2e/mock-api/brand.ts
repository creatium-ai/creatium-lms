// The organisation's theme, logo and pictures. Each test keeps its own.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { BRAND_PICTURES, BRAND_PICTURE_KINDS, type BrandPictureKind } from '@open-lms/contracts';
import { BROKEN_REQUEST_ID, PEOPLE } from './personas.ts';

interface Picture {
  version: string;
  contentType: string;
  data: string;
}

type Kept = { look: object | null; theme: string | null } & Record<
  BrandPictureKind,
  Picture | null
>;
type Part = keyof Kept;

const kept = new Map<string, Kept>();
const PATH = /^\/(me|admin)\/brand(?:\/(look|logo|icon|background|sign-in|admin-home|theme))?$/;
const PLAIN: Kept = {
  look: null,
  theme: null,
  logo: null,
  background: null,
  signIn: null,
  icon: null,
  adminHome: null,
};

export const isBrandPath = (path: string): boolean => PATH.test(path);

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json', 'x-request-id': BROKEN_REQUEST_ID });
  res.end(JSON.stringify(body));
}

const refuse = (res: ServerResponse, status: number, code: string) =>
  send(res, status, { error: { code, message: `mock ${code}`, requestId: BROKEN_REQUEST_ID } });

async function bodyOf(req: IncomingMessage): Promise<object> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString()) as object;
}

/** What comes after the `~` is one test's own organization, for everyone who signs in with it. */
export const keyOf = (token: string): string => token.replace(/^[^~]*~/, '~');

const brandOf = (token: string): Kept => kept.get(keyOf(token)) ?? PLAIN;

function sendBrand(res: ServerResponse, token: string): void {
  const brand = brandOf(token);
  const pictures = BRAND_PICTURE_KINDS.map((kind) => {
    const picture = brand[kind];
    return [kind, picture && { version: picture.version }];
  });
  send(res, 200, { look: brand.look, theme: brand.theme, ...Object.fromEntries(pictures) });
}

/** The end of an address says which part it is about. */
const partOf = (end: string): Part =>
  BRAND_PICTURE_KINDS.find((kind) => BRAND_PICTURES[kind] === end) ??
  (end === 'theme' ? 'theme' : 'look');

async function change(
  req: IncomingMessage,
  res: ServerResponse,
  token: string,
  part: Part,
): Promise<void> {
  const body = req.method === 'PUT' ? await bodyOf(req) : null;
  const isPicture = part !== 'look' && part !== 'theme';
  const value = body && isPicture ? { version: randomUUID(), ...body } : body;
  const change = part === 'theme' ? body : { [part]: value };
  kept.set(keyOf(token), { ...brandOf(token), ...change });
  sendBrand(res, token);
}

function personOf(token: string): { permissions: readonly string[] } | null {
  const key = token.replace(/~.*$/, '');
  return Object.hasOwn(PEOPLE, key) ? PEOPLE[key as keyof typeof PEOPLE] : null;
}

function sendPicture(res: ServerResponse, own: object | null): void {
  if (own) {
    send(res, 200, own);
  } else {
    refuse(res, 404, 'not_found');
  }
}

export async function answerBrand(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '';
  const person = personOf(token);
  const [, who, part] = PATH.exec(url.pathname) ?? [];
  if (!person) {
    refuse(res, 401, 'unauthenticated');
  } else if (part === undefined) {
    sendBrand(res, token);
  } else if (who === 'admin') {
    const allowed = person.permissions.includes('org.manage');
    await (allowed ? change(req, res, token, partOf(part)) : refuse(res, 403, 'forbidden'));
  } else {
    const kind = BRAND_PICTURE_KINDS.find((one) => BRAND_PICTURES[one] === part);
    sendPicture(res, kind ? brandOf(token)[kind] : null);
  }
}
