// The files beside the work for an assignment in the mock API: kept with the learner until the
// work is handed in, and then with that version (apps/api/src/routes/my-hand-in-files.ts).
import type { IncomingMessage, ServerResponse } from 'node:http';
import { HAND_IN_FILE_LIMITS, type CopyCloudFileBody, type HandInFile } from '@open-lms/contracts';
import { takePicked } from './cloud-files.ts';
import { sendFile } from './media.ts';
import { tokenOf } from './sessions.ts';

const PATH = /^\/me\/attempts\/([\w-]+)\/hand-in-files\/([\w-]+)(\/copy)?$/;
const PDF = 'application/pdf';
const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

interface Kept {
  file: HandInFile;
  body: Buffer;
}
/** By file, for good. */
const kept = new Map<string, Kept>();
/** By attempt: what waits for its next version. */
const drafts = new Map<string, HandInFile[]>();

export const draftsOf = (attemptId: string): HandInFile[] => drafts.get(attemptId) ?? [];

/** The files named for a version, which wait no more. Undefined when one is not there. */
export function takeDrafts(attemptId: string, ids: readonly string[]): HandInFile[] | undefined {
  const taken = draftsOf(attemptId).filter(({ id }) => ids.includes(id));
  if (taken.length !== ids.length) {
    return undefined;
  }
  drafts.delete(attemptId);
  return taken;
}

async function bytesOf(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

export interface FileAnswer {
  status: number;
  body: unknown;
}
interface Asked {
  /** Whether the one who asks is at this attempt. */
  isTheirs: (attemptId: string) => boolean;
  /** What the learner sees of the attempt now. */
  mine: (attemptId: string) => unknown;
  send: (answer: FileAnswer) => void;
}

const refused = (status: number, code: string): FileAnswer => ({
  status,
  body: { error: { code, message: `mock ${code}`, requestId: 'mock' } },
});

/** What was sent, or what was picked in a drive. Undefined when its ticket is over. */
async function sentOrPicked(req: IncomingMessage, url: URL) {
  const bytes = await bytesOf(req);
  if (req.method !== 'POST') {
    return { name: url.searchParams.get('fileName') ?? 'file.pdf', body: bytes };
  }
  const token = tokenOf(req.headers.authorization);
  return takePicked(token, JSON.parse(bytes.toString()) as CopyCloudFileBody);
}

/** As the real one: told from the bytes. */
const typeOf = (body: Buffer): HandInFile['type'] | undefined => {
  const start = body.toString('latin1', 0, 5);
  if (start === '%PDF-') {
    return PDF;
  }
  return start.startsWith('PK') ? WORD : undefined;
};

async function change(
  req: IncomingMessage,
  url: URL,
  [attemptId, id]: [string, string],
  mine: Asked['mine'],
): Promise<FileAnswer> {
  const others = draftsOf(attemptId).filter((file) => file.id !== id);
  if (req.method === 'DELETE') {
    drafts.set(attemptId, others);
    return { status: 200, body: mine(attemptId) };
  }
  const sent = await sentOrPicked(req, url);
  if (!sent || others.length >= HAND_IN_FILE_LIMITS.files) {
    return refused(409, 'conflict');
  }
  const { name, body } = sent;
  const type = typeOf(body);
  if (!type) {
    return refused(415, 'unsupported_file');
  }
  const file: HandInFile = { id, name, type, size: body.length };
  kept.set(id, { file, body });
  drafts.set(attemptId, [...others, file]);
  return { status: 200, body: mine(attemptId) };
}

/** Sends a file that is kept. False when there is none. */
export function sendKept(req: IncomingMessage, res: ServerResponse, id: string): boolean {
  const found = kept.get(id);
  if (found) {
    sendFile(req, res, found.body, found.file.type, {
      'content-disposition': `inline; filename="${found.file.name}"`,
    });
  }
  return found !== undefined;
}

/** False for an address that is none of these. */
export function answerHandInFiles(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  { isTheirs, mine, send }: Asked,
): boolean {
  const [, attemptId, id, copy] = PATH.exec(url.pathname) ?? [];
  if (attemptId === undefined || id === undefined) {
    return false;
  }
  if (!isTheirs(attemptId)) {
    send(refused(404, 'not_found'));
  } else if (req.method === (copy ? 'POST' : 'PUT') || req.method === 'DELETE') {
    void change(req, url, [attemptId, id], mine).then(send);
  } else if (!sendKept(req, res, id)) {
    send(refused(404, 'not_found'));
  }
  return true;
}
