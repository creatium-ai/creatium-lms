import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findCompanyPolicy } from '../company-policies/read.js';
import { pageOfPolicyText } from '../company-policies/same-words.js';
import { companyPolicies, companyPolicyVersions } from '../schema.js';
import { migrationsUpTo, removeMigrationFolders, seedLegacyPerson } from './migrations-up-to.js';
import {
  constraintOf,
  MIGRATIONS_FOLDER,
  openTestDb,
  seedOrganisation,
  type OpenTestDb,
} from './test-db.js';

const WORDS = '<b>Always.</b>';
const ADDRESS = 'https://example.test/rules';
const PAGE = pageOfPolicyText('Be kind.');

// Found by name, not by number: the number changes when another migration lands first.
function lastBeforePages(): string {
  const journal = JSON.parse(
    readFileSync(join(MIGRATIONS_FOLDER, 'meta', '_journal.json'), 'utf8'),
  ) as { entries: { tag: string }[] };
  const pages = journal.entries.findIndex(({ tag }) => tag.endsWith('_policy_pages'));
  return journal.entries[pages - 1].tag;
}

let t: OpenTestDb;
let org: string;

const upgrade = () => migrate(t.db, { migrationsFolder: MIGRATIONS_FOLDER });

/** As the version of the app before this migration writes it: it names no `doc`. */
async function oldPolicy(body: string | null, url: string | null): Promise<string> {
  const id = crypto.randomUUID();
  await t.db.execute(sql`insert into company_policies
    (id, organisation_id, title, body, url, must_accept, version, accept_from)
    values (${id}, ${org}, 'Rules', ${body}, ${url}, true, 1, 1)`);
  await t.db.execute(sql`insert into company_policy_versions
    (policy_id, version, organisation_id, title, body, url)
    values (${id}, 1, ${org}, 'Rules', ${body}, ${url})`);
  return id;
}

/** Everything that is kept of the policies, without the columns that came later. */
async function kept(): Promise<unknown[]> {
  const { rows } = await t.db.execute(sql`
    select to_jsonb(p) - '{doc,stopped_at}'::text[] as policy, to_jsonb(v) - 'doc' as version, to_jsonb(a) as accepted
    from company_policies p
    join company_policy_versions v on v.policy_id = p.id
    left join company_policy_acceptances a on a.policy_id = p.id
    order by p.id`);
  return rows;
}

beforeEach(async () => {
  t = await openTestDb(migrationsUpTo(lastBeforePages()));
  org = await seedOrganisation(t.db);
});
afterEach(() => t.close());
afterAll(removeMigrationFolders);

describe('upgrading a database that has policies', () => {
  it('keeps a text, a link and what people accepted as they are', async () => {
    const [text, link] = [await oldPolicy(WORDS, null), await oldPolicy(null, ADDRESS)];
    const person = await seedLegacyPerson(t.db, org);
    await t.db.execute(sql`insert into company_policy_acceptances
      (user_id, policy_id, version, organisation_id) values (${person}, ${text}, 1, ${org})`);
    const before = await kept();
    expect(before).toHaveLength(2);

    await upgrade();

    expect(await kept()).toEqual(before);
    const contentOf = async (id: string) => (await findCompanyPolicy(t.db, org, id))?.content;
    expect(await contentOf(text)).toEqual({ kind: 'text', text: WORDS });
    expect(await contentOf(link)).toEqual({ kind: 'link', url: ADDRESS });
  });

  it('holds exactly one kind of words from then on', async () => {
    const id = await oldPolicy(WORDS, null);
    await upgrade();
    const policy = { organisationId: org, title: 'Rules' };
    const version = { ...policy, policyId: id };
    await t.db.insert(companyPolicies).values({ ...policy, doc: PAGE });
    await t.db.insert(companyPolicyVersions).values({ ...version, version: 2, doc: PAGE });

    const both = { body: WORDS, doc: PAGE };
    const one = 'one_content';
    for (const words of [both, {}]) {
      expect(await constraintOf(t.db.insert(companyPolicies).values({ ...policy, ...words }))).toBe(
        `company_policies_${one}`,
      );
      expect(
        await constraintOf(
          t.db.insert(companyPolicyVersions).values({ ...version, version: 3, ...words }),
        ),
      ).toBe(`company_policy_versions_${one}`);
    }
  });
});

describe('the version of the app before it, while an update runs', () => {
  it('still makes, changes and publishes texts and links', async () => {
    await upgrade();
    await oldPolicy(null, ADDRESS);
    const id = await oldPolicy(WORDS, null);
    await t.db.execute(sql`update company_policies
      set body = null, url = ${ADDRESS}, version = 2 where id = ${id}`);
    await t.db.execute(sql`insert into company_policy_versions
      (policy_id, version, organisation_id, title, body, url)
      values (${id}, 2, ${org}, 'Rules', null, ${ADDRESS})`);
    expect(await findCompanyPolicy(t.db, org, id)).toMatchObject({
      version: 2,
      content: { kind: 'link', url: ADDRESS },
    });
  });

  it('can not write over a page it does not know', async () => {
    await upgrade();
    const [{ id }] = await t.db
      .insert(companyPolicies)
      .values({ organisationId: org, title: 'Rules', doc: PAGE })
      .returning();
    const write = t.db.execute(sql`update company_policies set body = '', url = null
      where id = ${id}`);
    expect(await constraintOf(write)).toBe('company_policies_one_content');
    expect(await findCompanyPolicy(t.db, org, id)).toMatchObject({
      content: { kind: 'page', doc: PAGE },
    });
  });
});
