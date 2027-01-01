import { writeFileSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/node-postgres';
import { operator } from '../operator.js';
import * as schema from '../schema.js';
import { runCli } from './cli.js';
import { READS } from './measure/reads/index.js';
import { COMPANIES } from './size.js';

process.exitCode = await runCli(process.argv.slice(2), {
  ...operator,
  connect: (url, logger) => {
    const db = drizzle({ connection: { connectionString: url }, schema, logger });
    return { db, close: () => db.$client.end() };
  },
  writeFile: (path, text) => writeFileSync(path, text),
  now: () => new Date(),
  companies: COMPANIES,
  reads: READS,
});
