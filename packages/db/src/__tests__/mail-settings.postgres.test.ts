import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import {
  findMailSettings,
  removeMailSettings,
  saveMailSettings,
  takeMailTest,
  type MailSettingsInput,
} from '../mail-settings.js';
import {
  mailSettings,
  mailTestAttempts,
  organisations,
  roleAssignments,
  users,
} from '../schema.js';
import { policy, seedActor } from './people.js';
import { openRealPostgres } from './real-postgres.js';

const url = process.env.TEST_POSTGRES_URL;

it.skipIf(!url)(
  'shares the limit across simultaneous mail tests on different connections',
  async () => {
    const { db, close } = await openRealPostgres(url ?? '', 'mail_tests');
    try {
      const [org] = await db.insert(organisations).values({ name: 'Training' }).returning();
      const [user] = await db
        .insert(users)
        .values({ organisationId: org.id, email: 'admin@example.test', status: 'active' })
        .returning();
      const results = await Promise.all(
        Array.from({ length: 10 }, () => takeMailTest(db, user.id)),
      );
      expect(results.filter(Boolean)).toHaveLength(5);
      expect(await db.select().from(mailTestAttempts)).toHaveLength(5);
    } finally {
      await close();
    }
  },
);

const input: MailSettingsInput = {
  host: 'smtp.example.test',
  port: 465,
  secure: true,
  username: 'delivery',
  sealedPassword: 'sealed',
  sealedWith: 'k1',
  fromName: 'Learning',
  fromAddress: 'courses@example.test',
};
const ROUNDS = 10;
const AT_ONCE = 6;

it.skipIf(!url)(
  'lets one of several saves at once through, with settings there before and without',
  { timeout: 120_000 },
  async () => {
    const { db, close } = await openRealPostgres(url ?? '', 'mail_saves');
    try {
      const [org] = await db.insert(organisations).values({ name: 'Training' }).returning();
      const admins = await Promise.all(
        Array.from({ length: AT_ONCE }, () => seedActor(db, org.id, 'it_admin')),
      );
      expect(await db.select().from(roleAssignments)).toHaveLength(AT_ONCE);
      const access = policy('roles');
      const race = (seen: Date | null) =>
        Promise.all(
          admins.map((admin, n) =>
            saveMailSettings(db, admin, access, { ...input, fromName: `Admin ${n}` }, { seen }),
          ),
        );
      for (let round = 0; round < ROUNDS; round++) {
        await db.delete(mailSettings);
        for (const seen of [null, 'saved'] as const) {
          const before = seen && ((await findMailSettings(db))?.updatedAt ?? null);
          const answers = await race(before);
          const saved = answers.filter((answer) => typeof answer !== 'string');
          expect(saved).toHaveLength(1);
          expect(answers.filter((answer) => answer === 'changed_meanwhile')).toHaveLength(
            AT_ONCE - 1,
          );
          expect(await findMailSettings(db)).toEqual(saved[0]);
        }
      }

      const seen = (await findMailSettings(db))?.updatedAt;
      const [removed, saved] = await Promise.all([
        removeMailSettings(db, admins[0], access, seen),
        saveMailSettings(db, admins[1], access, input, { seen }),
      ]);
      // Whichever came second is told of the first.
      expect([removed, typeof saved]).toEqual(
        removed === 'done' ? ['done', 'string'] : ['changed_meanwhile', 'object'],
      );
    } finally {
      await close();
    }
  },
);

it.skipIf(!url)(
  'waits for a company move that holds the admin, and does not block it',
  async () => {
    const { db, pool, close } = await openRealPostgres(url ?? '', 'mail_move');
    try {
      const [org] = await db.insert(organisations).values({ name: 'Training' }).returning();
      const admin = await seedActor(db, org.id, 'it_admin');
      let saving: ReturnType<typeof saveMailSettings> | undefined;
      await db.transaction(async (move) => {
        await move.select().from(users).where(eq(users.id, admin.id)).for('update');
        saving = saveMailSettings(db, admin, policy('roles'), input, { seen: null });
        await expect
          .poll(async () => {
            const { rows } = await pool.query(
              "select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
            );
            return rows.length;
          })
          .toBe(1);
        await move.insert(organisations).values({ name: 'Arriving' });
      });
      // There are two companies now, so nobody changes the settings of the whole install any more.
      expect(await saving).toBe('not_allowed');
      expect(await findMailSettings(db)).toBeUndefined();
    } finally {
      await close();
    }
  },
);
