import { googleDriveProvider } from '@open-lms/connectors/providers';
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { permissionsOf } from '@open-lms/contracts';
import { openTestDb, seedEveryTable } from '@open-lms/db/testing';
import { createApp } from '../../app.js';
import { type Authenticate } from '../../http/route.js';
import { type Principal } from '../../auth/principal.js';
import { testAccess } from '../../mcp/__tests__/access-fixture.js';
import { secretBox as connectorBox } from '../../modules/connectors/secret-box.js';
import { NO_CREATIUM } from '../../modules/creatium/settings.js';
import { NO_MEETINGS } from '../../modules/meetings/settings.js';
import { secretBox } from '../../modules/secrets/secret-box.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { memoryStore } from '../../storage/memory-store.js';
import { testLaunchKey } from '../launch-key.js';
import { ltiOptions } from '../lti-tool.js';
import { asBytes, readZip } from '../read-zip.js';
import { signedInAs } from '../test-app.js';
import { outsideAddress } from '../webhooks.js';
import {
  openUpload,
  seedThings,
  setApart,
  storeFile,
  storeVideo,
  type Db,
  type Server,
  type Things,
} from './things.js';

export interface Ask {
  /** `GET /courses/:courseId`, the way the route is registered. */
  route: string;
  /** The request, given one of each thing. Each id is then swapped for another organisation's. */
  with: (ids: Things) => { path: string; body?: object | string | Buffer; type?: string };
  headers?: Record<string, string>;
}
export interface Reply {
  status: number;
  text: string;
}
/** What came of one request: the answer, and when it writes both organisations' rows after it. */
interface Outcome {
  reply: Reply;
  mine: string[];
  theirs: string[];
}
/** The same request with the caller's own thing, another organisation's, and one nobody has. */
export interface Swapped {
  name: string;
  own: Outcome;
  their: Outcome;
  missing: Outcome;
}

export const isRead = ({ route }: Ask): boolean => route.startsWith('GET');
/** Reads that the audit log keeps a record of. */
const RECORDED = new Set([
  'GET /progress/courses/:courseId/learners/export',
  'GET /progress/courses/:courseId/gradebook/export',
  'GET /company-policies/:id/people/export',
  'GET /saved-reports/:id/export',
  'GET /people/:id/data-export',
  'GET /me/data-export',
  'GET /progress/learners/export',
  'GET /course-backups/:id/file',
  'GET /progress/courses/:courseId/polls/:itemId/export',
]);
export const writesRows = (ask: Ask): boolean => !isRead(ask) || RECORDED.has(ask.route);

class Undo extends Error {}

const INSTALL_KEY = Buffer.alloc(32, 7);
/** Different in every answer, whoever asks. A calendar file says when it was made. */
const CHANGES =
  /"(requestId|asOf|from|to|updatedAt|lastModified|created)":"[^"]*"|, as of [^.]*\.|DTSTAMP:\w+/g;
/** They refuse an update. None of them holds a setting that is read as one row. */
const FIXED = new Set([
  'audit_events',
  'company_policy_acceptances',
  'company_policy_versions',
  'consent_events',
  'org_unit_ancestors',
  'skill_plan_entries',
]);
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

const callerOf = (organisationId: string, { lead }: Things): Principal => ({
  id: lead,
  organisationId,
  email: 'caller@example.test',
  displayName: 'Caller',
  // The lead holds the second one. Some changes count only roles that are both held and signed in with.
  roles: ['it_admin', 'admin'],
  permissions: permissionsOf(['it_admin', 'admin']),
});

/** The app keeps one database for its life. This one is whichever `now` says. */
export const whichever = (now: () => Db): Db =>
  new Proxy({} as Db, {
    get: (_none, name) => {
      const db = now();
      const value: unknown = Reflect.get(db, name);
      return typeof value === 'function' ? (value.bind(db) as unknown) : value;
    },
  });

/** An app with every part of it switched on. */
export async function serverWith(
  db: Db,
  authenticate: Authenticate,
  media: Media,
): Promise<Server> {
  return createApp({
    pushEnabled: true,
    libraryPackages: true,
    db,
    authenticate,
    launchKey: (await testLaunchKey()).key,
    contextInstallMode: 'connected',
    connectors: {
      box: connectorBox(INSTALL_KEY),
      personal: {
        returnUrl: 'https://learn.example.test/connections/return',
        // Saving an app must not ask the real Google about it.
        providers: [{ ...googleDriveProvider(), refusesApp: async () => false }],
        readyMade: new Map([['google_drive', { clientId: 'shared', clientSecret: 'made-up' }]]),
      },
    },
    creatium: { ...NO_CREATIUM, status: 'ready', box: secretBox(INSTALL_KEY) },
    meetings: { ...NO_MEETINGS, status: 'ready', box: secretBox(INSTALL_KEY) },
    aiProviders: {
      status: 'ready',
      box: secretBox(INSTALL_KEY),
      fetch: () => Promise.reject(new Error('no network in this test')),
    },
    webhooks: {
      box: secretBox(INSTALL_KEY),
      post: () => Promise.resolve({ httpStatus: 204 }),
      resolve: outsideAddress,
    },
    lti: ltiOptions({
      fetch: () => Promise.reject(new Error('no network in this test')),
      // Also that of the tool in every organisation, which is an add-on: unlisted, it does nothing.
      addonHosts: ['addon.example.test', 'tool.example.test'],
    }),
    mcp: testAccess(authenticate),
    media,
    scorm: {
      store: memoryStore(),
      settings: {
        origin: 'https://content.example.test',
        webOrigin: 'https://learn.example.test',
        maxStateBytes: 20_000,
      },
    },
  });
}
type Media = ReturnType<typeof memoryMediaStore>;

async function organisationTables(db: Db): Promise<string[]> {
  const found = await db.execute<{ name: string }>(sql`
    select table_name as name from information_schema.columns
    join information_schema.tables using (table_schema, table_name)
    where table_schema = 'public' and table_type = 'BASE TABLE'
      and column_name = 'organisation_id' order by name`);
  return found.rows.map(({ name }) => name);
}

/**
 * Writes an organisation's rows again, so Postgres reads them after everybody else's. A query that
 * forgets the organisation and takes the first row then finds somebody else's.
 */
async function moveLast(db: Db, tables: string[], org: string): Promise<void> {
  for (const table of tables.filter((name) => !FIXED.has(name))) {
    await db.execute(sql`update ${sql.identifier(table)}
      set organisation_id = organisation_id where organisation_id = ${org}`);
  }
}

/** Every row of one organisation, as text. */
async function rowsOf(db: Db, tables: string[], org: string): Promise<string[]> {
  const parts = tables.map(
    (table) => sql`select ${table} || ' ' || row_to_json(x)::text as line
      from ${sql.identifier(table)} x where organisation_id = ${org}`,
  );
  parts.push(sql`select 'organisations ' || row_to_json(x)::text as line
    from organisations x where id = ${org}`);
  const found = await db.execute<{ line: string }>(
    sql`${sql.join(parts, sql` union all `)} order by line`,
  );
  return found.rows.map(({ line }) => line);
}

/** An answer without a text of its own: what is in the files of a ZIP, or a picture. */
export const textOf = async (file: unknown): Promise<string> =>
  Buffer.isBuffer(file) && file.toString('latin1', 0, 2) === 'PK'
    ? JSON.stringify(await readZip(file))
    : String(file);

export async function send(server: Server, ask: Ask, things: Things): Promise<Reply> {
  const { path, body, type } = ask.with(things);
  const method = ask.route.split(' ')[0].toLowerCase() as 'get';
  const call = request(server)[method](path);
  call.set(ask.headers ?? {});
  if (body) {
    call.set('content-type', type ?? 'application/json').send(body);
  }
  if (path.endsWith('/data-export')) {
    call.buffer(true).parse(asBytes);
  }
  const { status, text, body: file } = await call;
  return { status, text: (text ?? (await textOf(file))).replace(CHANGES, '') };
}

/** The ids a request names, found by watching which ones it reads. */
export function namesIn(ask: Ask, things: Things): (keyof Things)[] {
  const read = new Set<keyof Things>();
  const watched = new Proxy(things, {
    get: (all, name: keyof Things) => {
      read.add(name);
      return all[name];
    },
  });
  ask.with(watched);
  return [...read];
}

/**
 * Two organisations with a row in every table, and an app whose caller is an admin of the first.
 * Every request is undone, so each one meets the same rows. `whileAlone` runs before the second
 * organisation is there, with what the first one has.
 */
export async function openTwoOrganisations(
  whileAlone: (
    ask: (one: Ask) => Promise<Reply>,
    db: Db,
    org: string,
    mine: Things,
  ) => Promise<void>,
) {
  const t = await openTestDb();
  let current: Db = t.db;
  const mineOrg = await seedEveryTable(t.db);
  const mine = await seedThings(t.db, mineOrg);
  const media = memoryMediaStore();
  const start = () =>
    serverWith(
      whichever(() => current),
      signedInAs(callerOf(mineOrg, mine)),
      media,
    );
  const before = await start();
  await openUpload(t.db, media, mine);
  await storeVideo(t.db, media, mine);
  await storeFile(t.db, media, mine);

  /** Sends one request, reads what is asked of the rows after it, and undoes it. */
  async function undone<T>(server: Server, one: Ask, things: Things, after: (r: Reply) => T) {
    let seen: Awaited<T> | undefined;
    const running = t.db.transaction(async (tx) => {
      current = tx as unknown as Db;
      seen = await after(await send(server, one, things));
      throw new Undo();
    });
    await running
      .catch((err: unknown) => {
        if (!(err instanceof Undo)) {
          throw err;
        }
      })
      .finally(() => {
        current = t.db;
      });
    return seen!;
  }
  await whileAlone((one) => undone(before, one, mine, (reply) => reply), t.db, mineOrg, mine);

  // A new one, because the API keeps some answers for a while.
  const server = await start();
  const theirOrg = await seedEveryTable(t.db);
  const theirs = await seedThings(t.db, theirOrg);
  await openUpload(t.db, media, theirs);
  await storeVideo(t.db, media, theirs);
  await storeFile(t.db, media, theirs);
  await setApart(t.db, theirOrg);
  const tables = await organisationTables(t.db);
  await moveLast(t.db, tables, mineOrg);
  // One more behind the caller's, for a query that forgets the organisation and keeps the last row.
  const lastOrg = await seedEveryTable(t.db);
  await seedThings(t.db, lastOrg);
  await setApart(t.db, lastOrg);
  const theirRows = await rowsOf(t.db, tables, theirOrg);
  const theirIds = new Set(theirRows.join('\n').match(UUID));
  const pointingAtThem = (rows: string[]) =>
    rows.filter((row) => row.match(UUID)?.some((id) => theirIds.has(id)));
  /** None, or what a request leaves behind could not be told from what was there before it. */
  const sharedAtFirst = pointingAtThem(await rowsOf(t.db, tables, mineOrg));

  const ask = (one: Ask, things: Things = mine): Promise<Outcome> =>
    undone(server, one, things, async (reply) => {
      const rows = (org: string) => (writesRows(one) ? rowsOf(current, tables, org) : []);
      return { reply, mine: await rows(mineOrg), theirs: await rows(theirOrg) };
    });

  /** Sends it with other ids of some things. An id in an answer is `it`. */
  async function askNaming(one: Ask, ids: Partial<Things>): Promise<Outcome> {
    const got = await ask(one, { ...mine, ...ids });
    const text = Object.values(ids).reduce((all, id) => all.replaceAll(id, 'it'), got.reply.text);
    return { ...got, reply: { ...got.reply, text } };
  }

  /**
   * Sends it again for each id it names, with that one id swapped, and then with all of them.
   */
  async function swapEach(one: Ask): Promise<Swapped[]> {
    const swapped: Swapped[] = [];
    const names = namesIn(one, mine);
    const sets = names.map((name) => [name]);
    if (names.length > 1) {
      sets.push(names);
    }
    for (const some of sets) {
      const naming = (idOf: (name: keyof Things) => string) =>
        askNaming(one, Object.fromEntries(some.map((name) => [name, idOf(name)])));
      swapped.push({
        name: some.join(' and '),
        own: await naming((name) => mine[name]),
        their: await naming((name) => theirs[name]),
        missing: await naming(() => randomUUID()),
      });
    }
    return swapped;
  }

  return {
    server,
    ask,
    askNaming,
    swapEach,
    theirRows,
    /** The caller's rows that hold an id only the other organisation has. */
    pointingAtThem,
    sharedAtFirst,
    close: () => t.close(),
  };
}
export type TwoOrganisations = Awaited<ReturnType<typeof openTwoOrganisations>>;
