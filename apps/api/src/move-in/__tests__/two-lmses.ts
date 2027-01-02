import { createServer } from 'node:http';
import { type AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import { eq, isNull } from 'drizzle-orm';
import { bootstrapFirstAdmin, readMovedFiles, schema, type MovedFile } from '@open-lms/db';
import { openTestDb, seedEveryTable, type OpenTestDb } from '@open-lms/db/testing';
import { loggedApp } from '../../__tests__/logged-app.js';
import { newLinkSecret } from '../../invites/link.js';
import { memoryMediaStore, type MemoryMediaStore } from '../../storage/memory-multipart.js';

const { cmi5Packages, companyMoves, organisations, roleAssignments, scormPackages, users, videos } =
  schema;
export const EMAIL = 'first-admin@example.test';
export const ROLE = 'it_admin';
export const PART = 64;

export const bytesOf = ({ key, size }: MovedFile): Buffer =>
  Buffer.from(key.repeat(Math.ceil(size / key.length) + 1)).subarray(0, size);

/** Gives the shared rows a place in storage. A video is longer than three parts. */
async function placeSeededFiles({ db }: OpenTestDb, id: string) {
  for (const video of await db.select().from(videos).where(eq(videos.organisationId, id))) {
    const place = { storageKey: `videos/${id}/${video.id}`, byteSize: PART * 3 + 5 };
    await db.update(videos).set(place).where(eq(videos.id, video.id));
  }
  await db
    .update(scormPackages)
    .set({ storagePrefix: `scorm/${id}/course/package/` })
    .where(isNull(scormPackages.libraryItemId));
  await db
    .update(cmi5Packages)
    .set({ storagePrefix: `cmi5/${id}/course/package/` })
    .where(isNull(cmi5Packages.libraryItemId));
}

/** Puts every file of the company where the LMS keeps them. */
async function fillStore({ db }: OpenTestDb, id: string, store: MemoryMediaStore) {
  const { files } = await readMovedFiles(db, id);
  for (const file of files) {
    const { size: length, contentType } = file;
    await store.put(file.key, Readable.from([bytesOf(file)]), { length, contentType });
  }
  return files;
}

/** The person who sets up the new LMS is an admin of the company there, with the same email. */
async function seedAdmin({ db }: OpenTestDb, organisationId: string): Promise<string> {
  const [admin] = await db
    .insert(users)
    .values({ organisationId, email: EMAIL, displayName: 'Ada', status: 'active' })
    .returning();
  await db.insert(roleAssignments).values({ organisationId, userId: admin.id, role: ROLE });
  return admin.id;
}

/** An LMS that was just installed, whose first admin has signed in. */
async function newLms({ db }: OpenTestDb) {
  const first = { email: EMAIL, organisationName: 'New', role: ROLE, adminRoles: [ROLE] };
  await bootstrapFirstAdmin(db, first);
  const [admin] = await db
    .update(users)
    .set({ externalId: 'new-account', status: 'active' })
    .where(eq(users.email, EMAIL))
    .returning();
  return { adminId: admin.id, ownId: admin.organisationId };
}

/**
 * Two whole LMSs, each with a database of its own, and a real connection to the old one. The
 * company has something in every table. A new LMS has used its code, unless `codeUsed` is false.
 */
export async function twoLmses({
  codeUsed = true,
  prepareSource,
}: {
  codeUsed?: boolean;
  prepareSource?: (source: OpenTestDb, organisationId: string) => Promise<void>;
} = {}) {
  const [from, to] = [await openTestDb(), await openTestDb()];
  const oldStore = memoryMediaStore();
  const id = await seedEveryTable(from.db);
  await placeSeededFiles(from, id);
  await prepareSource?.(from, id);
  const personId = await seedAdmin(from, id);
  const files = await fillStore(from, id, oldStore);
  const { value: key, hash: keyHash } = newLinkSecret();
  const { value: code, hash: codeHash } = newLinkSecret();
  const codeExpiresAt = new Date(Date.now() + 60 * 60_000);
  const connect = codeUsed ? { keyHash, connectedAt: new Date() } : { codeHash, codeExpiresAt };
  await from.db.update(companyMoves).set(connect).where(eq(companyMoves.organisationId, id));
  const server = createServer(loggedApp({ db: from.db, media: oldStore }).app);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  const isClosed = async () => {
    const [row] = await from.db.select().from(organisations).where(eq(organisations.id, id));
    return row.closedAt !== null;
  };
  const close = async () => {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
    await Promise.all([from.close(), to.close()]);
  };
  const origin = `http://127.0.0.1:${port}`;
  return {
    from,
    to,
    id,
    personId,
    files,
    oldStore,
    key,
    code,
    origin,
    server,
    isClosed,
    close,
    ...(await newLms(to)),
  };
}

export type TwoLmses = Awaited<ReturnType<typeof twoLmses>>;

/** From now on the old LMS says that other tables and columns move. */
export const otherVersion = ({ server }: TwoLmses) =>
  server.prependListener('request', (req, res) => {
    if (req.url === '/move/size') {
      const end = res.end.bind(res) as (body: string) => typeof res;
      // Of the same length, as that was said already.
      res.end = ((body: unknown) =>
        end(String(body).replace(/("layout":")./, '$1!'))) as typeof res.end;
    }
  });
