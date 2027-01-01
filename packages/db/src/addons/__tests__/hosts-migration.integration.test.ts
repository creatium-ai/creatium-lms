import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, expect, it } from 'vitest';
import { seedLtiTool } from '../../__tests__/lti-seeds.js';
import { migrationsUpTo, removeMigrationFolders } from '../../__tests__/migrations-up-to.js';
import { MIGRATIONS_FOLDER, openTestDb, seedOrganisation } from '../../__tests__/test-db.js';
import { ltiAddons, webhooks } from '../../schema.js';

afterAll(removeMigrationFolders);

it('gives an add-on that was there every host of its addresses', async () => {
  const { db, close } = await openTestDb(migrationsUpTo('0126_lti_addons'));
  try {
    const organisationId = await seedOrganisation(db);
    const { id: toolId } = await seedLtiTool(db, organisationId, {
      loginUrl: 'https://login.example.test:8443/start?a=b',
      redirectUris: ['https://tool.example.test/launch', 'https://EU.example.test/launch'],
      targetLinkUri: 'https://tool.example.test/launch',
      deepLinkUrl: null,
      jwksUrl: 'https://keys.example.test',
    });
    await db.execute(sql`insert into lti_addons (tool_id, organisation_id, domain, maker, asked)
      values (${toolId}, ${organisationId}, 'example.test', 'A maker', '{}')`);
    await db.insert(webhooks).values({
      ...{ organisationId, toolId, url: 'https://hooks.example.test/lms', events: ['test'] },
      ...{ sealedSecret: 'sealed', sealedWith: 'k1' },
    });
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    const [{ hosts }] = await db.select({ hosts: ltiAddons.hosts }).from(ltiAddons);
    expect(hosts.toSorted()).toEqual([
      'eu.example.test',
      'example.test',
      'hooks.example.test',
      'keys.example.test',
      'login.example.test',
      'tool.example.test',
    ]);
  } finally {
    await close();
  }
});
