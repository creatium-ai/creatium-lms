import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { openTestDb, seedPerson, type OpenTestDb } from '../../__tests__/test-db.js';
import { auditEvents, brandLogos, organisations, pendingImportCodes } from '../../schema.js';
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
    out: vi.fn((line: string) => output.push(line)),
  } satisfies CompanyCli;
  return { deps, output, close, run: (...args: string[]) => runCompanies(args, deps) };
}

it('lists only a selected company’s overdue import-code IDs', async () => {
  const { slug, overdue, fresh, other } = await importCodes();
  const cli = command();
  expect(await cli.run('import-codes', slug)).toBe(0);
  expect(cli.output).toContain(overdue);
  expect(cli.deps.out).toHaveBeenCalledWith(overdue);
  expect(cli.output.join(' ')).not.toContain(fresh);
  expect(cli.output.join(' ')).not.toContain(other);
  expect(cli.output.join(' ')).not.toContain('@example.test');
  expect(cli.deps.confirm).not.toHaveBeenCalled();
  expect(await cli.run('import-codes', 'unknown-company')).toBe(1);
});

it('acknowledges just one overdue ID after exact confirmation, and can be repeated', async () => {
  const { slug, overdue, fresh, other } = await importCodes();
  const refused = command(slug);
  expect(await refused.run('import-code-ack', slug, overdue)).toBe(1);
  expect(refused.deps.connect).not.toHaveBeenCalled();
  expect(await command(overdue).run('import-code-ack', slug, overdue, '--yes')).toBe(2);
  expect(await command().run('import-code-ack', slug, 'not-a-person-id')).toBe(2);
  expect(await command(other).run('import-code-ack', slug, other)).toBe(0);
  expect(await command(fresh).run('import-code-ack', slug, fresh)).toBe(0);

  const cli = command(overdue);
  expect(await cli.run('import-code-ack', slug, overdue)).toBe(0);
  expect(cli.deps.confirm).toHaveBeenCalledWith(overdue, expect.stringContaining('manual'));
  expect(cli.output).toContain('Pending sign-in setup acknowledged.');
  expect(await cli.run('import-code-ack', slug, overdue)).toBe(0);
  expect(cli.output).toContain('No overdue pending setup matched. Nothing was changed.');
  const rows = await t.db.select().from(pendingImportCodes);
  expect(rows.map(({ personId }) => personId)).toEqual(expect.arrayContaining([fresh, other]));
  expect(rows.map(({ personId }) => personId)).not.toContain(overdue);
});

it('uses an explicit organization ID for a company without an address', async () => {
  const { slug, organisationId, overdue, fresh, other } = await importCodes(true);
  const cli = command(overdue);
  expect(await cli.run('import-codes', '--organisation-id', organisationId)).toBe(0);
  expect(cli.output).toEqual([overdue]);
  expect(await cli.run('import-codes', slug, '--organisation-id', organisationId)).toBe(2);
  expect(await cli.run('import-codes', '--organisation-id', 'invalid')).toBe(2);
  expect(await cli.run('list', '--organisation-id', organisationId)).toBe(2);
  expect(cli.deps.connect).toHaveBeenCalledTimes(1);

  const acknowledge = (...args: string[]) =>
    cli.run('import-code-ack', overdue, '--organisation-id', organisationId, ...args);
  expect(await acknowledge('--yes')).toBe(2);
  cli.deps.confirm.mockResolvedValueOnce(organisationId);
  expect(await acknowledge()).toBe(1);
  expect(cli.deps.connect).toHaveBeenCalledTimes(1);
  expect(await acknowledge()).toBe(0);
  expect(cli.deps.confirm).toHaveBeenLastCalledWith(
    overdue,
    expect.stringContaining(organisationId),
  );
  expect(await acknowledge()).toBe(0);
  const remaining = (await t.db.select().from(pendingImportCodes)).map(({ personId }) => personId);
  expect(remaining).toEqual(expect.arrayContaining([fresh, other]));
  expect(remaining).not.toContain(overdue);
});

async function importCodes(slugless = false) {
  const slug = `code-${crypto.randomUUID().slice(0, 8)}`;
  const [tenant, another] = await t.db
    .insert(organisations)
    .values([
      { name: 'Private name', slug: slugless ? null : slug },
      { name: 'Other company', slug: `${slug}-other` },
    ])
    .returning();
  const overdue = await seedPerson(t.db, tenant.id, { email: 'private@example.test' });
  const fresh = await seedPerson(t.db, tenant.id);
  const other = await seedPerson(t.db, another.id);
  const old = new Date(Date.now() - 20 * 60 * 1000);
  await t.db.insert(pendingImportCodes).values([
    { organisationId: tenant.id, personId: overdue, createdAt: old },
    { organisationId: tenant.id, personId: fresh },
    { organisationId: another.id, personId: other, createdAt: old },
  ]);
  return { slug, organisationId: tenant.id, overdue, fresh, other };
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
    ['import-codes'],
    ['import-code-ack'],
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
