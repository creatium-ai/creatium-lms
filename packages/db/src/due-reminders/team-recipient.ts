import { sql } from 'drizzle-orm';
import { rowsOf } from '../courses/raw.js';
import { readForEmail, type TakenEmail } from '../mail-queue/index.js';
import { type Database } from '../sign-in.js';
import { personInScope, type UnitScope } from '../unit-scope.js';
import { type DueLetter } from './letter.js';
import { TEAM_MANAGER, wantsWeekly, weeklyKey, weeklyOn, type WeeklyKind } from './weekly.js';

export const PEOPLE_SHOWN = 20;
/** Of each person. Somebody new can have a hundred, and the email would be cut off. */
export const COURSES_SHOWN = 5;

/** A weekly email to a manager about their people, of all their teams. */
export interface TeamLetter<Person> extends Pick<DueLetter, 'to' | 'name' | 'company'> {
  total: number;
  /** The first twenty. */
  people: Person[];
}

interface Manager {
  email: string;
  name: string | null;
  companyName: string;
  slug: string | null;
  units: string[];
}

/** Only this week's claim, and only units where this person still holds the manager role. */
const recipient = (db: Database, kind: WeeklyKind, { claim, organisationId, userId }: TakenEmail) =>
  rowsOf<Manager>(
    db,
    sql`select m.email, m.display_name as name, o.name as "companyName", o.slug,
        array_agg(distinct r.org_unit_id::text) as units
      from mail_queue q
      join users m on m.id = q.user_id
      join organisations o on o.id = q.organisation_id and o.closed_at is null
      join due_reminder_settings s on s.organisation_id = o.id and ${weeklyOn(kind)}
      join role_assignments r on r.user_id = m.id and ${TEAM_MANAGER} and ${wantsWeekly(kind)}
      where q.claim = ${claim} and q.state = 'sending' and q.kind = ${kind}
        and q.organisation_id = ${organisationId} and q.user_id = ${userId}
        and q.key = ${weeklyKey(sql`q.kind`, sql`q.user_id`)}
      group by m.id, o.id`,
  );

/** The people of these teams whom the email may name: never the manager, or somebody who left. */
export const teamMembers = (scope: UnitScope, manager: string) => sql`
  select u.id from users u
  where u.organisation_id = ${scope.organisationId} and u.status <> 'deactivated'
    and u.id <> ${manager} and ${personInScope(scope, sql`u.id`)}`;

/** Whom the email goes to and who is in it now. Nothing when nobody is left to name. */
export function readTeamLetter<Row extends { total: number }>(
  db: Database,
  kind: WeeklyKind,
  taken: TakenEmail,
  read: (tx: Database, scope: UnitScope, manager: string) => Promise<Row[]>,
): Promise<TeamLetter<Omit<Row, 'total'>> | undefined> {
  return readForEmail(db, taken, async (tx) => {
    const [manager] = await recipient(tx, kind, taken);
    if (!manager) {
      return undefined;
    }
    const { email, name, companyName, slug, units } = manager;
    const scope = { organisationId: taken.organisationId, units };
    const rows = await read(tx, scope, taken.userId);
    if (!rows.length) {
      return undefined;
    }
    const people = rows.map(({ total: _total, ...person }) => person);
    return { to: email, name, company: { name: companyName, slug }, total: rows[0].total, people };
  });
}
