import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { openTestDb, seedPerson, type OpenTestDb } from '../../__tests__/test-db.js';
import { auditEvents, brandLogos, organisations } from '../../schema.js';
import { runCompanies, type CompanyCli } from '../cli.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

function command(reply = '') {
  const output: string[] = [];
  const close = vi.fn(async () => undefined);
  const deps = {
    env: { DATABASE_URL: 'test-database' },
    readFile: () => undefined,
    connect: vi.fn(() => ({ db: t.db, close })),
    confirm: vi.fn(async () => reply),
    readInput: async () => '',
    out: (line: string) => output.push(line),
  } satisfies CompanyCli;
  return { deps, output, close, run: (...args: string[]) => runCompanies(args, deps) };
}

it('lists independent counts, closes by exact address and reopens with one audit event per change', async () => {
  const { db } = t;
  const [a, b] = await db
    .insert(organisations)
    .values([
      { name: 'Maple School', slug: 'maple' },
      { name: 'Willow School', slug: 'willow' },
    ])
    .returning();
  await seedPerson(db, a.id);
  await seedPerson(db, a.id, { status: 'active' });
  await seedPerson(db, a.id, { status: 'deactivated', deactivatedAt: new Date() });
  await seedPerson(db, b.id);
  await db
    .insert(brandLogos)
    .values({ organisationId: b.id, contentType: 'image/png', bytes: Buffer.from('picture') });
  const refused = command('willow');
  expect(await refused.run('close', 'maple')).toBe(1);
  expect(await db.select().from(auditEvents)).toEqual([]);
  const cli = command('maple');
  expect(await cli.run('close', 'maple')).toBe(0);
  expect(cli.deps.confirm).toHaveBeenCalledWith('maple', 'Everyone at maple will lose access.');
  expect(await cli.run('list')).toBe(0);
  expect(cli.output).toContain(
    ['Maple School', 'maple', '2', '0', a.createdAt.toISOString(), 'closed'].join('\t'),
  );
  expect(cli.output).toContain(
    ['Willow School', 'willow', '1', '7', b.createdAt.toISOString(), 'open'].join('\t'),
  );
  expect(await cli.run('close', 'maple', '--yes')).toBe(0);
  expect(await cli.run('open', 'maple')).toBe(0);
  expect(await cli.run('close', 'missing', '--yes')).toBe(1);
  expect(cli.deps.confirm).toHaveBeenCalledTimes(1);
  expect(cli.close).toHaveBeenCalledTimes(5);
  const events = await db.select().from(auditEvents).orderBy(auditEvents.createdAt);
  expect(events.map((e) => [e.organisationId, e.targetId, e.action, e.actorId])).toEqual([
    [a.id, a.id, 'organisation.closed', null],
    [a.id, a.id, 'organisation.reopened', null],
  ]);
  expect((await db.select().from(organisations)).every((row) => row.closedAt === null)).toBe(true);
});

it('asks before it opens a company without its old LMS, and only one that waits for it', async () => {
  const refused = command('no');
  expect(await refused.run('move-open', 'oak-hill')).toBe(1);
  expect(refused.deps.connect).not.toHaveBeenCalled();
  expect(refused.deps.confirm).toHaveBeenCalledWith(
    'oak-hill',
    expect.stringContaining('close oak-hill there first'),
  );
  const cli = command();
  expect(await cli.run('move-open', 'oak-hill', '--yes')).toBe(1);
  expect(cli.output).toEqual([
    'No move of oak-hill is waiting for its old LMS. Nothing was changed.',
  ]);
});

it('rejects invalid commands without connecting and never prints a database error message', async () => {
  const cli = command();
  for (const args of [
    [],
    ['list', 'maple'],
    ['close'],
    ['close', 'maple', 'willow'],
    ['open', 'maple', '--yes'],
    ['erase', 'willow'],
  ]) {
    expect(await cli.run(...args)).toBe(2);
  }
  expect(cli.deps.connect).not.toHaveBeenCalled();
  cli.deps.connect.mockImplementation(() => {
    throw new Error('private-database-detail');
  });
  expect(await cli.run('list')).toBe(1);
  expect(cli.output.join(' ')).not.toContain('private-database-detail');
});

it('accepts --yes without prompting and keeps the company with the similar address open', async () => {
  const { db } = t;
  await db.insert(organisations).values([
    { name: 'Pine', slug: 'pine' },
    { name: 'Pine Valley', slug: 'pine-valley' },
  ]);
  const cli = command();
  expect(await cli.run('close', 'pine', '--yes')).toBe(0);
  expect(cli.deps.confirm).not.toHaveBeenCalled();
  const rows = await db.select().from(organisations);
  expect(rows.find((row) => row.slug === 'pine')?.closedAt).toBeInstanceOf(Date);
  expect(rows.find((row) => row.slug === 'pine-valley')?.closedAt).toBeNull();
});
