import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { changedWithoutLimit } from './changes-that-wait.js';
import { MIGRATIONS_FOLDER } from './test-db.js';

/** Those before it had shipped when this rule came, and a shipped migration never changes. */
const FIRST_WITH_THE_RULE = 85;

const HOW = `A migration waits for everyone who still uses a table, such as a backup, and everyone who
comes after waits behind it. So it has to give up. Put this first in the file:

  SET LOCAL lock_timeout = '5s';--> statement-breakpoint

and this last, after a "--> statement-breakpoint" of its own:

  SET LOCAL lock_timeout TO DEFAULT;`;

const migrations = readdirSync(MIGRATIONS_FOLDER)
  .filter((file) => file.endsWith('.sql'))
  .map((file) => file.slice(0, -'.sql'.length));
const changedBy = (name: string) =>
  changedWithoutLimit(readFileSync(join(MIGRATIONS_FOLDER, `${name}.sql`), 'utf8'));

describe('a migration that changes a table people already use', () => {
  it('builds the attempts index before locking tables for coach memory', () => {
    const name = migrations.find((file) => file.endsWith('_coach_memory'));
    const sql = readFileSync(join(MIGRATIONS_FOLDER, name + '.sql'), 'utf8');
    const index = sql.indexOf('CREATE INDEX "attempts_enrolment_finished"');
    expect(index).toBeGreaterThan(-1);
    expect(index).toBeLessThan(sql.indexOf('ALTER TABLE'));
  });

  it('explicitly opts the removed lesson index into the production online runner', () => {
    const name = migrations.find((file) => file.endsWith('_removed_lessons'));
    expect(name).toBeDefined();
    const content = readFileSync(join(MIGRATIONS_FOLDER, `${name}.sql`), 'utf8');
    expect(content).toMatch(/^-- open-lms:online-index course_items_removed\b/m);
    expect(content.match(/^CREATE INDEX\b/gm)).toHaveLength(1);
  });

  it('gives up waiting for it after a while', () => {
    const waiting = migrations
      .filter((name) => parseInt(name, 10) >= FIRST_WITH_THE_RULE)
      .map((name) => ({ name, tables: changedBy(name) }))
      .filter(({ tables }) => tables.length > 0)
      .map(({ name, tables }) => `${name}: ${tables.join(', ')}`);

    expect(waiting, HOW).toEqual([]);
  });

  it.each([
    ['0082_course_after_a_course', ['enrolment_rules']],
    ['0083_completion_marks', []],
  ])('is told apart from one that does: %s', (name, tables) => {
    expect(changedBy(name)).toEqual(tables);
  });
});

describe('what counts as such a change', () => {
  const LIMIT = `SET LOCAL lock_timeout = '5s';`;
  const ADD = 'ALTER TABLE "courses" ADD COLUMN "a" text;';

  it.each([
    ['a changed table', ADD, 'courses'],
    ['one named with its schema', 'alter table only public.courses add a int;', 'courses'],
    ['an index', 'CREATE UNIQUE INDEX "a" ON "courses" USING btree ("id");', 'courses'],
    ['an index that goes', 'DROP INDEX "courses_a";', 'courses_a'],
    ['a table that goes', 'DROP TABLE IF EXISTS "courses";', 'courses'],
    [
      'a trigger',
      'CREATE TRIGGER "a" AFTER UPDATE OF "title" ON "courses" FOR EACH ROW EXECUTE FUNCTION f();',
      'courses',
    ],
    ['a trigger that goes', 'DROP TRIGGER IF EXISTS "a" ON "courses";', 'courses'],
    ['a change before the limit', `${ADD}${LIMIT}`, 'courses'],
    [
      'a change after the limit is gone',
      `${LIMIT}SET LOCAL lock_timeout TO DEFAULT;${ADD}`,
      'courses',
    ],
    ['a limit of nothing', `SET LOCAL lock_timeout = '0';${ADD}`, 'courses'],
    ['a limit in a comment', `-- ${LIMIT}\n${ADD}`, 'courses'],
    [
      'a limit inside a function',
      `CREATE FUNCTION f() SET lock_timeout = '5s' AS $$ $$;${ADD}`,
      'courses',
    ],
  ])('is %s', (_what, sql, table) => {
    expect(changedWithoutLimit(sql)).toEqual([table]);
  });

  it.each([
    ['a change within the limit', `${LIMIT}${ADD}SET LOCAL lock_timeout TO DEFAULT;`],
    ['a change of a table it makes', `CREATE TABLE "courses" ("id" uuid);${ADD}`],
    ['a change in a comment', `-- ${ADD}`],
    ['new rows', `INSERT INTO "courses" ("a") VALUES ('b');`],
  ])('is not %s', (_what, sql) => {
    expect(changedWithoutLimit(sql)).toEqual([]);
  });
});
