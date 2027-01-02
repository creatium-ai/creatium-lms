import { fileURLToPath } from 'node:url';
import { entityKind, sql } from 'drizzle-orm';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { onConnect } from './fast-start.js';
import { outliveLostConnections, type OnLost } from './lost-connections.js';
import { migrateOnlineIndex } from './online-index.js';
import * as schema from './schema.js';

export { schema };
export * from './ai-provider.js';
export * from './lesson-explanations.js';
export * from './creatium.js';
export * from './creatium-courses.js';
export * from './creatium-drafts.js';
export * from './creatium-courses-made.js';
export * from './meeting-server.js';
export * from './audit.js';
export { nobodyIn } from './audit-actor.js';
export * from './course-backups/index.js';
export * from './course-emails/index.js';
export * from './due-reminders/index.js';
export * from './notifications/index.js';
export * from './mail-queue/index.js';
export * from './mail-settings.js';
export * from './mcp-settings.js';
export * from './messages/index.js';
export * from './audit-log/index.js';
export * from './ai-coach.js';
export * from './desktop-app.js';
export * from './brand.js';
export * from './company-by-address.js';
export * from './learner-layout.js';
export * from './languages.js';
export * from './brand-fonts/index.js';
export * from './calendar-links.js';
export * from './community/index.js';
export * from './notices/index.js';
export * from './connectors/index.js';
export * from './coach-memory.js';
export * from './practice-history.js';
export * from './consents.js';
export * from './context-policies.js';
export * from './courses/index.js';
export * from './db-fault.js';
export * from './category-rules/index.js';
export * from './enrolment-rules/index.js';
export * from './learning-log/index.js';
export * from './learner-notes/index.js';
export * from './learning-paths/index.js';
export * from './lesson-files/index.js';
export * from './lesson-search/index.js';
export * from './videos/index.js';
export * from './first-admin.js';
export { nextCompanySlug } from './company-slug.js';
export * from './company-sign-up.js';
export * from './company-count.js';
export * from './company-limits.js';
export { companyStorageBytes, checkCompanyStorage, localCompanyFonts } from './company-storage.js';
export * from './company-access.js';
export * from './badges/index.js';
export * from './company-policies/index.js';
export * from './company-registration/index.js';
export * from './saved-reports/index.js';
export * from './calendar-events/index.js';
export * from './people/index.js';
export * from './person-data/index.js';
export * from './invites/index.js';
export * from './library/index.js';
export * from './questions/index.js';
export * from './lesson-pages/index.js';
export * from './move/index.js';
export { SAMPLE_ORGANISATION_ID } from './sample-data/ids.js';
export * from './sign-in.js';
export * from './first-sign-in.js';
export * from './my-lms.js';
export { type PeerAnswerJson, type PeerReviewJson } from './schema/peer-review-json.js';
export { type PollJson } from './schema/poll-json.js';
export * from './sign-in-services.js';
export * from './vouched-accounts.js';
export * from './google-accounts.js';
export * from './groups/index.js';
export * from './group-role-mappings.js';
export * from './scim-tokens.js';
export * from './seen-name.js';
export * from './setup.js';
export * from './org-tree-change.js';
export * from './job-roles.js';
export * from './job-delete.js';
export * from './job-read.js';
export * from './job-write.js';
export * from './prior-learning/index.js';
export * from './skill-plans/index.js';
export * from './own-fields/index.js';
// A role over a unit is changed from outside only through people/unit-role-changes, which first
// asks whether the actor may change the person. The unchecked functions stay in the package.
export {
  addUnitMember,
  removeUnitMember,
  type Added,
  type HeldRefusal,
  type HeldRefusalReason,
  type HeldTarget,
  type Removed,
  type RoleTarget,
} from './org-unit-held.js';
export * from './org-unit-people.js';
export * from './org-units-change.js';
export * from './org-units-delete.js';
export * from './org-units-read.js';
export * from './skills.js';
export * from './unit-scope.js';
export * from './webhooks/index.js';
export * from './addons/index.js';

export type Db = ReturnType<typeof createDb>;

export function createDb(url = process.env.DATABASE_URL, onLost?: OnLost) {
  if (!url) {
    throw new Error('DATABASE_URL is not set');
  }
  // A connection that nobody uses does not keep a process from ending.
  const connection = { connectionString: url, allowExitOnIdle: true, onConnect };
  const db = drizzle({ connection, schema });
  outliveLostConnections(db.$client, onLost);
  return db;
}

/** Folder with the generated SQL migrations; shipped with the package. */
export const migrationsFolder = fileURLToPath(new URL('../migrations', import.meta.url));

/** The in-process smoke tests use Drizzle's PGlite driver, without a node-postgres connection. */
function isEmbeddedTestDb(db: Db): boolean {
  const driver = db.constructor as { [entityKind]?: string };
  return driver[entityKind] === 'PgliteDatabase';
}

/** Applies every migration that has not run yet. Safe to call on each start. */
export async function runMigrations(db: Db): Promise<void> {
  if (
    !isEmbeddedTestDb(db) &&
    (await migrateOnlineIndex(db.$client, migrationsFolder, 'drizzle'))
  ) {
    return;
  }
  await migrate(db, { migrationsFolder });
}

/**
 * The same, for a database that allows no schema besides `public`. Drizzle's own function always
 * runs CREATE SCHEMA, which Postgres then refuses even for a schema that exists.
 */
export async function runMigrationsInPublic(db: Db): Promise<void> {
  if (!isEmbeddedTestDb(db) && (await migrateOnlineIndex(db.$client, migrationsFolder, 'public'))) {
    return;
  }
  const history = sql`public.__drizzle_migrations`;
  await db.execute(
    sql`create table if not exists ${history} (id serial primary key, hash text not null, created_at bigint)`,
  );
  const last = await db.execute<{ created_at: string }>(
    sql`select created_at from ${history} order by created_at desc limit 1`,
  );
  const lastRun = Number(last.rows[0]?.created_at ?? 0);
  await db.transaction(async (tx) => {
    for (const migration of readMigrationFiles({ migrationsFolder })) {
      if (migration.folderMillis <= lastRun) {
        continue;
      }
      for (const statement of migration.sql) {
        await tx.execute(sql.raw(statement));
      }
      await tx.execute(
        sql`insert into ${history} (hash, created_at) values (${migration.hash}, ${migration.folderMillis})`,
      );
    }
  });
}

/** Creates each schema if missing, e.g. one for Keycloak in the same database. */
export async function ensureSchemas(db: Db, names: string[]): Promise<void> {
  for (const name of names) {
    await db.execute(sql`create schema if not exists ${sql.identifier(name)}`);
  }
}

/** True when the database answers a trivial query. */
export async function ping(db: Db): Promise<boolean> {
  try {
    await db.execute(sql`select 1`);
    return true;
  } catch {
    return false;
  }
}
export * from './lti/index.js';
export * from './overview/index.js';
export * from './background-jobs/index.js';
