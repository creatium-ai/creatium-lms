import {
  createDb,
  ensureSchemas,
  runMigrations,
  runMigrationsInPublic,
  type Db,
} from '@open-lms/db';
import { extraSchemas, onlyPublicSchema } from './config.js';
import { reasonOf } from './errors.js';
import { logger } from './logger.js';

/** Creates configured schemas and applies pending migrations for the Helm Job and API startup. */
export async function migrate(db: Db): Promise<void> {
  if (onlyPublicSchema()) {
    return runMigrationsInPublic(db);
  }
  await ensureSchemas(db, extraSchemas());
  await runMigrations(db);
}

/** On connections of their own, as the limits on those of the API could cut a migration short. */
async function migrateAlone(url: string | undefined): Promise<void> {
  const db = createDb(url);
  try {
    await migrate(db);
  } finally {
    await db.$client.end();
  }
}

/** For an installation without a separate step for migrations. */
export async function migrateOnStart(env: NodeJS.ProcessEnv): Promise<void> {
  if (env.MIGRATE_ON_START === 'true') {
    await migrateAlone(env.DATABASE_URL);
    logger.info('migrations applied');
  }
}

if (import.meta.main) {
  try {
    await migrateAlone(process.env.DATABASE_URL);
    logger.info('migrations applied');
  } catch (error) {
    logger.error({ reason: reasonOf(error) }, 'migrations failed');
    process.exitCode = 1;
  }
}
