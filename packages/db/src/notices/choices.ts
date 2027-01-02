import { and, eq, ne, sql, type SQL } from 'drizzle-orm';
import { recordAudit, type AuditActor, type Transaction } from '../audit.js';
import { holdOpenCompany } from '../company-access.js';
import { rowsOf } from '../courses/raw.js';
import { mutedNotices, users } from '../schema.js';
import { type Database } from '../sign-in.js';
import { isMuted, type Notice, type NoticeChannel } from './muted.js';

type Self = AuditActor & { id: string };
type Person = Pick<Self, 'id' | 'organisationId'>;

export interface NoticeChoice {
  notice: Notice;
  channel: NoticeChannel;
  on: boolean;
}

interface Given {
  channel: NoticeChannel;
  /** Whether this person gets it at all, before their own choice: the company's switches first. */
  when: (person: Person) => SQL;
}

const remindersOf = ({ organisationId }: Person) =>
  sql`from due_reminder_settings s where s.organisation_id = ${organisationId} and s.enabled`;

/** A weekly email to the managers of teams, while the company sends it: `since` is its column. */
const weekly = (since: SQL): readonly Given[] => [
  {
    channel: 'email',
    when: (person) => sql`exists (select 1 ${remindersOf(person)} and ${since} is not null)
      and exists (select 1 from role_assignments r
        where r.organisation_id = ${person.organisationId} and r.user_id = ${person.id}
          and r.role = 'manager' and r.org_unit_id is not null)`,
  },
];

/** Every notice a person may turn off. A new one adds its line here, and asks `isMuted`. */
const GIVEN: Readonly<Record<Notice, readonly Given[]>> = {
  course_assigned: [
    {
      channel: 'email',
      when: ({ organisationId }) => sql`exists (select 1 from course_email_settings s
        where s.organisation_id = ${organisationId})`,
    },
  ],
  course_due: [
    { channel: 'email', when: (person) => sql`exists (select 1 ${remindersOf(person)})` },
  ],
  team_late: weekly(sql`s.managers_since`),
  team_finished: weekly(sql`s.completions_since`),
  message: [
    {
      channel: 'phone',
      when: ({ id, organisationId }) => sql`exists (select 1 from push_devices d
        where d.organisation_id = ${organisationId} and d.user_id = ${id})`,
    },
  ],
  community: [
    {
      channel: 'inbox',
      when: ({ organisationId }) => sql`exists (select 1 from community_settings s
        where s.organisation_id = ${organisationId} and s.enabled)`,
    },
  ],
};

const rowOf = (person: Person, notice: Notice, { channel, when }: Given): SQL => {
  const columns = {
    organisationId: sql`${person.organisationId}::uuid`,
    userId: sql`${person.id}::uuid`,
  };
  return sql`select ${notice}::text as notice, ${channel}::text as channel,
    not ${isMuted(columns, notice, channel)} as "on" where ${when(person)}`;
};

/**
 * What the person gets and may turn off, as it stands. What their company does not send is left out:
 * nobody can turn it on for themselves.
 */
export async function noticeChoices(db: Database, person: Person): Promise<NoticeChoice[]> {
  const notices = Object.keys(GIVEN) as Notice[];
  const asked = notices.flatMap((notice) =>
    GIVEN[notice].map((given) => rowOf(person, notice, given)),
  );
  const rows = await rowsOf<NoticeChoice>(db, sql.join(asked, sql` union all `));
  return rows.sort((one, other) => notices.indexOf(one.notice) - notices.indexOf(other.notice));
}

// Held until the end of the change: whoever deactivates the person waits.
async function holdActive(tx: Transaction, { id, organisationId }: Person): Promise<boolean> {
  const found = await tx
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.id, id),
        eq(users.organisationId, organisationId),
        ne(users.status, 'deactivated'),
      ),
    )
    .for('no key update');
  return found.length > 0;
}

/** False when it stood so already. */
async function write(tx: Transaction, { id, organisationId }: Person, choice: NoticeChoice) {
  const { notice, channel, on } = choice;
  const row = { organisationId, userId: id, notice, channel };
  const changed = on
    ? await tx
        .delete(mutedNotices)
        .where(
          and(
            eq(mutedNotices.organisationId, organisationId),
            eq(mutedNotices.userId, id),
            eq(mutedNotices.notice, notice),
            eq(mutedNotices.channel, channel),
          ),
        )
        .returning()
    : await tx.insert(mutedNotices).values(row).onConflictDoNothing().returning();
  return changed.length > 0;
}

/**
 * The person turns one notice on or off, for themselves only. An email that waits is not taken out
 * of the queue: it is asked again right before sending. Saving what stands already records nothing.
 */
export function chooseNotice(
  db: Database,
  actor: Self,
  choice: NoticeChoice,
): Promise<'saved' | 'deactivated'> {
  return db.transaction(async (tx) => {
    await holdOpenCompany(tx, actor.organisationId, 'share');
    if (!(await holdActive(tx, actor))) {
      return 'deactivated';
    }
    if (await write(tx, actor, choice)) {
      const { notice, channel, on } = choice;
      await recordAudit(tx, actor, {
        action: 'person.notice_choice_changed',
        targetId: actor.id,
        details: { notice, channel, choice: on ? 'on' : 'off' },
      });
    }
    return 'saved';
  });
}
