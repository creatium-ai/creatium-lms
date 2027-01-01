// Files an author copies from elsewhere: the same paths and answers as the real API
// (apps/api/src/routes/cloud-files.ts). Off until a test turns it on for its own sign-in.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { CloudFileList, CloudFileSources, CopyCloudFileBody } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { keepFile } from './lesson-files.ts';
import { anOfficeFile } from './office.ts';
import { aPdf } from './pdf.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';
import { MOCK_API_PORT } from './personas.ts';

const WEB_URL = `http://localhost:${process.env.E2E_WEB_PORT ?? 3000}`;
const PATH = '/cloud-files';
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

function copy(token: string, { ticket, fileId }: CopyCloudFileBody): Answer {
  const file = Object.values(CLOUD_FILES).find(({ id }) => id === fileId);
  if (!file || tickets.get(ticket) !== token) {
    return failure('conflict');
  }
  tickets.delete(ticket);
  const body = fileId === 'plan' ? anOfficeFile('docx') : aPdf('Price list 2027');
  return keepFile(token, file.name, body);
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
  return path === '/list' ? ok(listOf(body.folderId)) : copy(token, body);
}

/** The provider, where the person says yes at once. Google's own picker adds the file. */
function goBack(res: ServerResponse, { searchParams }: URL): void {
  const state = searchParams.get('state') ?? '';
  const picked =
    searchParams.get('provider') === 'google_drive'
      ? { picked_file_ids: CLOUD_FILES.picked.id }
      : {};
  const query = new URLSearchParams({ state, code: 'allowed', ...picked });
  res.writeHead(302, { location: `${WEB_URL}/connections/return?${query}` });
  res.end();
}

export const isCloudFilesPath = (pathname: string): boolean =>
  [PATH, TEST].some((path) => pathname === path || pathname.startsWith(`${path}/`));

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
  const caller = whoCalls(req);
  if ('status' in caller) {
    send(res, personaFailure(caller));
    return;
  }
  const isAuthor = permissionsNow(caller.token).includes('courses.manage');
  const path = url.pathname.slice(PATH.length);
  send(res, isAuthor ? await answer(req, path, caller.token) : failure('forbidden'));
}
