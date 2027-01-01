// Files an author or a learner copies from elsewhere: the same paths and answers as the real API
// (apps/api/src/routes/cloud-files.ts and my-cloud-files.ts). A learner's copy goes to
// hand-in-files.ts. Off until a test turns it on for its own sign-in.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { CloudFileList, CloudFileSources, CopyCloudFileBody } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { keepFile } from './lesson-files.ts';
import { anOfficeFile } from './office.ts';
import { aPdf } from './pdf.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';
import { MOCK_API_PORT } from './personas.ts';
import { sessionFor, tokenOf } from './sessions.ts';

const WEB_URL = `http://localhost:${process.env.E2E_WEB_PORT ?? 3000}`;
const PATH = '/cloud-files';
const LEARNER_PATH = `/me${PATH}`;
const TEST = '/__cloud-files';
const CONTROL = `${TEST}/control`;
const SIGN_IN = `${TEST}/sign-in`;

const SOURCES: CloudFileSources = {
  items: [
    { provider: 'google_drive', name: 'Google Drive', listed: false },
    { provider: 'onedrive', name: 'OneDrive', listed: true },
  ],
};
export const CLOUD_FILES = {
  picked: { id: 'picked', name: 'Price list 2027.pdf' },
  listed: { id: 'plan', name: 'Call plan.docx' },
} as const;
const TOO_LARGE = 300 * 1024 * 1024;

const on = new Set<string>();
/** Whose each ticket is. Used once, as the real one. */
const tickets = new Map<string, string>();

const ok = (body: unknown, status = 200): Answer => ({ status, body });

function listOf(folderId?: string): CloudFileList {
  const file = { kind: 'file', fits: true, byteSize: 48_000 } as const;
  const items: CloudFileList['items'] = folderId
    ? [{ ...file, ...CLOUD_FILES.listed }]
    : [
        { id: 'calls', name: 'Calls', kind: 'folder', byteSize: null, fits: true },
        { ...file, id: 'huge', name: 'Every call.pdf', byteSize: TOO_LARGE, fits: false },
      ];
  return { items, next: null };
}

/** What a ticket gives its own person, once. */
export function takePicked(token: string, { ticket, fileId }: CopyCloudFileBody) {
  const file = Object.values(CLOUD_FILES).find(({ id }) => id === fileId);
  if (!file || tickets.get(ticket) !== token) {
    return undefined;
  }
  tickets.delete(ticket);
  const body = fileId === 'plan' ? anOfficeFile('docx') : aPdf('Price list 2027');
  return { name: file.name, body };
}

function copy(token: string, body: CopyCloudFileBody): Answer {
  const picked = takePicked(token, body);
  return picked ? keepFile(token, picked.name, picked.body) : failure('conflict');
}

function signIn(provider: string): Answer {
  const query = new URLSearchParams({ state: `file-${randomUUID()}`, provider });
  return ok({ url: `http://localhost:${MOCK_API_PORT}${SIGN_IN}?${query}` });
}

async function answer(req: IncomingMessage, path: string, token: string): Promise<Answer> {
  const [, provider] = /^\/(\w+)\/sign-in$/.exec(path) ?? [];
  if (path === '') {
    return ok(on.has(token) ? SOURCES : { items: [] });
  }
  if (provider) {
    return signIn(provider);
  }
  const body = (await readJson(req)) as CopyCloudFileBody & { folderId?: string };
  if (path === '/open') {
    const ticket = randomUUID();
    tickets.set(ticket, token);
    return ok({ ticket });
  }
  if (path === '/close') {
    tickets.delete(body.ticket);
    return ok(null);
  }
  return path === '/list' ? ok(listOf(body.folderId)) : copy(token, body);
}

/** The provider, where the person says yes at once. Google's own picker adds the file. */
function goBack(res: ServerResponse, { searchParams }: URL): void {
  const state = searchParams.get('state') ?? '';
  const query = new URLSearchParams({ state, code: 'allowed' });
  if (searchParams.get('provider') === 'google_drive') {
    query.set('picked_file_ids', CLOUD_FILES.picked.id);
  }
  res.writeHead(302, { location: `${WEB_URL}/connections/return?${query}` });
  res.end();
}

export const isCloudFilesPath = (pathname: string): boolean =>
  [PATH, LEARNER_PATH, TEST].some((path) => pathname === path || pathname.startsWith(`${path}/`));

async function answerLearner(req: IncomingMessage, path: string): Promise<Answer> {
  const token = tokenOf(req.headers.authorization);
  return sessionFor(token)
    ? answer(req, path, token)
    : personaFailure({ status: 401, code: 'unauthenticated' });
}

export async function answerCloudFiles(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  if (url.pathname === CONTROL) {
    on.add(url.searchParams.get('token') ?? '');
    send(res, ok({}));
    return;
  }
  if (url.pathname === SIGN_IN) {
    goBack(res, url);
    return;
  }
  if (url.pathname.startsWith(LEARNER_PATH)) {
    send(res, await answerLearner(req, url.pathname.slice(LEARNER_PATH.length)));
    return;
  }
  const caller = whoCalls(req);
  if ('status' in caller) {
    send(res, personaFailure(caller));
    return;
  }
  const isAuthor = permissionsNow(caller.token).includes('courses.manage');
  const path = url.pathname.slice(PATH.length);
  send(res, isAuthor ? await answer(req, path, caller.token) : failure('forbidden'));
}
