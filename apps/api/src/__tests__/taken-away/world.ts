import { type Server } from 'node:http';
import request from 'supertest';
import { openTestDb, seedOrganisation } from '@open-lms/db/testing';
import { createAuthenticate } from '../../auth/authenticate.js';
import { loadPrincipal } from '../../auth/principal.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { type Db } from '../isolation/things.js';
import { serverWith, textOf, whichever } from '../isolation/two-organisations.js';
import { asBytes } from '../read-zip.js';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
export interface Answer {
  status: number;
  text: string;
}

const ZIPPED = /\/data-export$|^\/courses\/[^/]*\/export$/;

class Undo extends Error {}

/** The whole app for one company. Who asks is said by name, and looked up as after a sign-in. */
export async function openUndoableWorld() {
  const t = await openTestDb();
  let current: Db = t.db;
  const db = whichever(() => current);
  const org = await seedOrganisation(t.db);
  const media = memoryMediaStore();
  const authenticate = createAuthenticate(
    (subject) => Promise.resolve({ subject, emailVerified: true, otpVerified: true }),
    (claims, asked) => loadPrincipal(db, claims, undefined, asked),
  );
  // Listens for all requests, which is faster than once for each.
  const listen = async () => (await serverWith(db, authenticate, media)).listen(0);
  let server: Server = await listen();

  async function ask(who: string, method: Method, path: string, body?: object): Promise<Answer> {
    const call = request(server)[method](path).set('authorization', `Bearer ${who}`);
    if (ZIPPED.test(path)) {
      call.buffer(true).parse(asBytes);
    }
    const { status, text, body: file } = await call.send(body);
    return { status, text: text ?? (await textOf(file)) };
  }

  /** A request that has to work: its answer. */
  async function sure<T = { id: string }>(...asked: Parameters<typeof ask>): Promise<T> {
    const { status, text } = await ask(...asked);
    if (status >= 300) {
      throw new Error(`${asked.slice(0, 3).join(' ')}: ${status} ${text}`);
    }
    return (text === '' ? undefined : JSON.parse(text)) as T;
  }

  /** Whatever `change` does to the rows is taken back at the end. */
  async function undone<T>(change: () => Promise<T>): Promise<T> {
    let result: { is: T } | undefined;
    // A new one, because the API keeps some answers for a while.
    server.close();
    server = await listen();
    await t.db
      .transaction(async (tx) => {
        current = tx as unknown as Db;
        result = { is: await change() };
        throw new Undo();
      })
      .catch((error: unknown) => {
        if (!(error instanceof Undo)) {
          throw error;
        }
      })
      .finally(() => {
        current = t.db;
      });
    return (result as { is: T }).is;
  }

  async function close(): Promise<void> {
    server.close();
    await t.close();
  }

  return { db, org, media, ask, sure, undone, close };
}
export type UndoableWorld = Awaited<ReturnType<typeof openUndoableWorld>>;
