// The organization's theme, logo and pictures. Each test keeps its own.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  BRAND_PICTURES,
  BRAND_PICTURE_KINDS,
  STANDARD_LAYOUT,
  type BrandPictureKind,
} from '@open-lms/contracts';
import { BROKEN_REQUEST_ID, PEOPLE } from './personas.ts';

interface Picture {
  version: string;
  contentType: string;
  data: string;
}

type Kept = { look: object | null; theme: string | null; layout?: object } & Record<
  BrandPictureKind,
  Picture | null
>;
type Part = keyof Kept;

const kept = new Map<string, Kept>();
const brandPath = (path: string) => (path === '/admin/brand/v2/icon' ? '/admin/brand/icon' : path);
const PATH =
  /^\/(me|admin)\/brand(?:\/(look|logo|icon|background|sign-in|admin-home|theme|layout|website(?:\/pictures)?))?$/;
const PLAIN: Kept = {
  look: null,
  theme: null,
  logo: null,
  background: null,
  signIn: null,
  icon: null,
  adminHome: null,
};

export const isBrandPath = (path: string): boolean => PATH.test(brandPath(path));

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
  const { look, theme, layout } = brand;
  send(res, 200, { look, theme, layout, ...Object.fromEntries(pictures) });
}

/** The end of an address says which part it is about. */
const partOf = (end: string): Part =>
  BRAND_PICTURE_KINDS.find((kind) => BRAND_PICTURES[kind] === end) ??
  (['theme', 'layout'] as const).find((part) => part === end) ??
  'look';

async function change(
  req: IncomingMessage,
  res: ServerResponse,
  token: string,
  part: Part,
): Promise<void> {
  const body = req.method === 'PUT' ? await bodyOf(req) : null;
  const isPicture = !['look', 'theme', 'layout'].includes(part);
  const value = body && isPicture ? { version: randomUUID(), ...body } : body;
  const change = part === 'theme' ? body : { [part]: value };
  const current = brandOf(token);
  const next = { ...current, ...change };
  if (part === 'look' && body) {
    next.look = { mainColor: '#10515A', accentColor: '#D9A73E', ...current.look, ...body };
  }
  if (part === 'layout') {
    next.layout = { ...STANDARD_LAYOUT, ...current.layout, ...body };
  }
  kept.set(keyOf(token), next);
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

const pending = new Map<string, number>();
export const pendingReads = (token: string): number => pending.get(token) ?? 0;

async function website(req: IncomingMessage, res: ServerResponse, part: string, token: string) {
  const { address } = (await bodyOf(req)) as { address: string };
  if (address === 'slow.example') {
    // Count open API connections, so the test can check both ends of a cancellation.
    pending.set(token, pendingReads(token) + 1);
    res.once('close', () => {
      pending.set(token, pendingReads(token) - 1);
    });
    return;
  }
  if (part === 'website') {
    const colors = {
      main: '#B84B21',
      second: '#145A67',
      accent: null,
      page: null,
      card: null,
      text: null,
    };
    const brand = {
      colors,
      strongest: [colors.main],
      headingFont: null,
      bodyFont: null,
      corners: null,
    };
    send(res, 200, { brand });
    return;
  }
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40" viewBox="0 0 120 40"><path fill="#B84B21" d="M0 40L28 0L56 40ZM60 40L88 0L116 40Z"/></svg>';
  const logo = { contentType: 'image/svg+xml', data: Buffer.from(svg).toString('base64') };
  send(res, 200, { logos: [logo], photos: [] });
}

function adminBrand(req: IncomingMessage, res: ServerResponse, token: string, part: string) {
  return part.startsWith('website')
    ? website(req, res, part, token)
    : change(req, res, token, partOf(part));
}

export async function answerBrand(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '';
  const person = personOf(token);
  const [, who, part] = PATH.exec(brandPath(url.pathname)) ?? [];
  if (!person) {
    refuse(res, 401, 'unauthenticated');
  } else if (part === undefined) {
    sendBrand(res, token);
  } else if (who === 'admin') {
    const allowed = person.permissions.includes('org.manage');
    await (allowed ? adminBrand(req, res, token, part) : refuse(res, 403, 'forbidden'));
  } else {
    const kind = BRAND_PICTURE_KINDS.find((one) => BRAND_PICTURES[one] === part);
    sendPicture(res, kind ? brandOf(token)[kind] : null);
  }
}
