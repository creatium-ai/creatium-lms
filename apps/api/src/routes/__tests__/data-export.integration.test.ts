import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import {
  deactivate,
  seedOrganisation,
  seedPerson,
  seedPersonData,
  type SeededPersonData,
} from '@open-lms/db/testing';
import request from 'supertest';
import { asBytes, readZip } from '../../__tests__/read-zip.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { newScimToken } from '../../scim/auth.js';

let w: World;
let seeded: SeededPersonData;
let admin: Actor;
beforeAll(async () => {
  w = await openWorld({ mcp: true });
  seeded = await seedPersonData(w.db, w.org);
  await seedPersonData(w.db, w.org);
});
// Nobody makes more files than one person may.
beforeEach(async () => {
  admin = await w.actor(['admin']);
});
afterAll(() => w.close());

const exportPath = (id: string) => `/people/${id}/data-export`;
const MINE = '/me/data-export';

async function download(who: Actor, path: string) {
  const res = await request(w.server)
    .get(path)
    .set('authorization', `Bearer ${who.token}`)
    .buffer(true)
    .parse(asBytes);
  expect(res.status, String(res.body)).toBe(200);
  return { res, files: await readZip(res.body as Buffer) };
}
const exportsLogged = async () =>
  (await w.db.select().from(schema.auditEvents)).filter(
    ({ action }) => action === 'person.data_exported',
  );

describe("the file of a person's data", () => {
  it('is a ZIP to save, kept nowhere, without the name of the person', async () => {
    const { res } = await download(admin, exportPath(seeded.person.id));
    expect(res.headers).toMatchObject({
      'content-type': 'application/zip',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    });
    expect(res.headers['content-disposition']).toMatch(
      /^attachment; filename="?personal-data-\d{4}-\d{2}-\d{2}\.zip"?$/,
    );
  });

  it('has rows of every kind, and nobody else in any of its files', async () => {
    const { files } = await download(admin, exportPath(seeded.person.id));
    const lists = Object.entries(files)
      .filter(([name]) => name.endsWith('.json'))
      .flatMap(([, text]) => Object.entries(JSON.parse(text) as Record<string, unknown[]>));
    expect(lists.filter(([, rows]) => rows.length === 0).map(([as]) => as)).toEqual([]);

    const all = Object.values(files).join('\n');
    expect(all).not.toMatch(/coach_note|coach_memory_off/);
    const everybody = await w.db.select().from(schema.users);
    const others = everybody.filter(({ id }) => id !== seeded.person.id);
    const theirs = others.flatMap(({ id, email, displayName }) => [id, email, displayName ?? id]);
    expect(theirs.length).toBeGreaterThan(15);
    expect([...theirs, ...seeded.secrets].filter((one) => all.includes(one))).toEqual([]);
    expect(files['index.html']).toContain(seeded.person.name);
  });

  it.each(['little', 'big'])('reads UTF-16 without a mark, saved as %s-endian', async (id) => {
    const { files } = await download(admin, exportPath(seeded.person.id));
    const { documents } = JSON.parse(files['lesson-data.json']) as {
      documents: Record<string, unknown>[];
    };
    const saved = documents.find((one) => one.document_id === id);
    expect(saved).toMatchObject({ content: `note for [left out] by ${seeded.person.email}` });
    expect(saved).not.toHaveProperty('content_base64');
  });

  it('is in the log, with who made it', async () => {
    await download(admin, exportPath(seeded.person.id));
    const log = await admin.call('get', `/audit-events?action=person.data_exported&limit=1`);
    expect(log.body.items).toEqual([
      expect.objectContaining({
        actor: expect.objectContaining({ id: admin.id }),
        subject: expect.objectContaining({ id: seeded.person.id, type: 'person' }),
        details: {},
      }),
    ]);
  });

  it('can be made of a deactivated person', async () => {
    const gone = await seedPerson(w.db, w.org);
    await deactivate(w.db, gone);
    const { files } = await download(admin, exportPath(gone));
    expect(JSON.parse(files['person.json'])).toMatchObject({ details: [{ id: gone }] });
  });
});

describe('who may make it', () => {
  it.each([[['manager']], [['author']], [[]]] as const)(
    'is not somebody with %j',
    async (roles) => {
      const before = await exportsLogged();
      const reply = await (await w.actor([...roles])).call('get', exportPath(seeded.person.id));
      expect(reply.status).toBe(403);
      expect(await exportsLogged()).toEqual(before);
    },
  );

  it('is not the manager of a team, also not of a person in it', async () => {
    const [{ orgUnitId }] = (await w.db.select().from(schema.orgUnitMembers)).filter(
      ({ userId }) => userId === seeded.person.id,
    );
    const manager = await w.actor();
    await w.db
      .insert(schema.roleAssignments)
      .values({ organisationId: w.org, userId: manager.id, role: 'manager', orgUnitId });
    expect((await manager.call('get', `/people/${seeded.person.id}`)).status).toBe(200);
    expect((await manager.call('get', exportPath(seeded.person.id))).status).toBe(403);
  });

  it('is nobody in another company, for whom there is no such person', async () => {
    const before = await exportsLogged();
    const outsider = await w.actor(['it_admin'], w.otherOrg);
    const reply = await outsider.call('get', exportPath(seeded.person.id));
    expect(reply.status).toBe(404);
    expect(reply.body.error.message).not.toContain(seeded.person.id);
    expect(await exportsLogged()).toEqual(before);
  });

  it.each([
    ['without a token', undefined],
    ['with a token of a company directory', newScimToken().token],
    ['with a token of an outside tool', 'a'.repeat(64)],
  ])('is nobody %s', async (_, token) => {
    for (const path of [exportPath(seeded.person.id), MINE]) {
      const asked = request(w.server).get(path);
      const reply = await (token ? asked.set('authorization', `Bearer ${token}`) : asked);
      expect(reply.status).toBe(401);
    }
  });
});

describe('my own data', () => {
  it('is for everybody who is signed in, theirs only, and in the log', async () => {
    const learner = await w.actor();
    const { files } = await download(learner, `${MINE}?id=${seeded.person.id}`);
    expect(JSON.parse(files['person.json'])).toMatchObject({
      details: [{ id: learner.id, coach_memory_off: false }],
    });
    expect(Object.values(files).join('')).not.toContain(seeded.person.email);
    expect((await exportsLogged()).filter(({ actorId }) => actorId === learner.id)).toEqual([
      expect.objectContaining({ targetId: learner.id, organisationId: w.org }),
    ]);
  });

  it('is of the company one is signed in to', async () => {
    const elsewhere = await seedOrganisation(w.db);
    const there = await w.actor([], elsewhere);
    const { files } = await download(there, MINE);
    expect(await exportsLogged()).toContainEqual(
      expect.objectContaining({ actorId: there.id, organisationId: elsewhere }),
    );
    expect(Object.keys(files)).toHaveLength(6);
  });
});

describe('how often', () => {
  it('is ten times in a while for one person, over both ways, and says when to ask again', async () => {
    for (let made = 0; made < 9; made += 1) {
      expect((await admin.call('get', MINE)).status).toBe(200);
    }
    expect((await admin.call('get', exportPath(admin.id))).status).toBe(200);
    const refused = await admin.call('get', MINE);
    expect(refused.status).toBe(429);
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(800);
    const another = await w.actor(['admin']);
    expect((await another.call('get', MINE)).status).toBe(200);
  });
});
