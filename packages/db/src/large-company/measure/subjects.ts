import { sql, type SQL } from 'drizzle-orm';
import { rowsOf } from '../../courses/raw.js';
import { SampleDataError } from '../../sample-data/reason.js';
import { type Database } from '../../sign-in.js';
import { wholeOrganisation, type UnitScope } from '../../unit-scope.js';

/** Who and what the reads are asked about: the largest of each kind, where time goes first. */
export interface Subjects {
  everyone: UnitScope;
  /** What a manager of one division, or of one team, may see. */
  ofDivision: UnitScope;
  ofTeam: UnitScope;
  division: string;
  author: string;
  /** Who has the most courses, and someone in the middle. */
  busy: string;
  typical: string;
  /** With the most learners, and made of modules. */
  course: string;
  path: string;
  group: string;
}

// Each finds one id in the company `org`.
const ASKED = {
  division: (org: SQL) => sql`select a.ancestor_id from org_unit_ancestors a
    join org_unit_members m on m.org_unit_id = a.descendant_id
    join org_units u on u.id = a.ancestor_id and u.parent_id is null
    where a.organisation_id = ${org} group by 1 order by count(*) desc, 1 limit 1`,
  team: (org: SQL) => sql`select org_unit_id from org_unit_members
    where organisation_id = ${org} group by 1 order by count(*) desc, 1 limit 1`,
  author: (org: SQL) => sql`select user_id from role_assignments
    where organisation_id = ${org} and role = 'author' order by 1 limit 1`,
  busy: (org: SQL) => sql`select user_id from enrolments
    where organisation_id = ${org} group by 1 order by count(*) desc, 1 limit 1`,
  typical: (org: SQL) => sql`select user_id from (select user_id,
      percent_rank() over (order by count(*), user_id) as place
    from enrolments where organisation_id = ${org} group by 1) p
    where place >= 0.5 order by place limit 1`,
  course: (org: SQL) => sql`select e.course_id from enrolments e
    join courses c on c.id = e.course_id and c.has_modules
    where e.organisation_id = ${org} group by 1 order by count(*) desc, 1 limit 1`,
  path: (org: SQL) => sql`select path_id from learning_path_learners
    where organisation_id = ${org} group by 1 order by count(*) desc, 1 limit 1`,
  group: (org: SQL) => sql`select group_id from group_members
    where organisation_id = ${org} group by 1 order by count(*) desc, 1 limit 1`,
};

type Asked = keyof typeof ASKED;

const ORG = sql`(select organisation_id from users group by 1 order by count(*) desc, 1 limit 1)`;

export async function findSubjects(db: Database): Promise<Subjects> {
  const columns = Object.entries(ASKED).map(
    ([name, find]) => sql`(${find(sql`big.id`)})::text as ${sql.identifier(name)}`,
  );
  const [found] = await rowsOf<Record<Asked, string | null> & { org: string | null }>(
    db,
    sql`select big.id::text as org, ${sql.join(columns, sql`, `)} from (select ${ORG} as id) big`,
  );
  const missing = Object.entries(found).filter(([, id]) => id === null);
  if (missing.length > 0) {
    throw new SampleDataError('this database does not hold the large company: run fill first');
  }
  const { org, team, ...ids } = found as Record<Asked | 'org', string>;
  const of = (unit: string): UnitScope => ({ organisationId: org, units: [unit] });
  return {
    ...ids,
    everyone: wholeOrganisation(org),
    ofDivision: of(ids.division),
    ofTeam: of(team),
  };
}
