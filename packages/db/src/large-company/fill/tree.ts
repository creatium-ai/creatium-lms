import { sql, type SQL } from 'drizzle-orm';
import { type Company } from '../size.js';
import { type Made, type Section } from './section.js';
import { chance, idOf, pick, upTo, whole, word } from './values.js';

const g = sql`g`;
const departmentsOf = ({ divisions, departmentsEach }: Company) => divisions * departmentsEach;
const teamsOf = (company: Company) => departmentsOf(company) * company.teamsEach;

interface Level {
  name: 'division' | 'department' | 'team';
  kind: 'division' | 'team';
  count: number;
  /** The unit above the nth one. */
  above: SQL;
}

const levelsOf = (company: Company): Level[] => {
  const parent = (level: string, each: number) =>
    idOf(company, level, sql`(g - 1) / ${whole(each)} + 1`);
  return [
    { name: 'division', kind: 'division', count: company.divisions, above: sql`null::uuid` },
    {
      name: 'department',
      kind: 'division',
      count: departmentsOf(company),
      above: parent('division', company.departmentsEach),
    },
    {
      name: 'team',
      kind: 'team',
      count: teamsOf(company),
      above: parent('department', company.teamsEach),
    },
  ];
};

// Together in one statement: the links between units are then made once.
const units: Section = {
  name: 'units',
  write: ({ company, org }) => sql`
    insert into org_units (id, organisation_id, parent_id, kind, name)
    ${sql.join(
      levelsOf(company).map(
        ({ name, kind, count, above }) => sql`
          select ${idOf(company, name, g)}, ${org}, ${above}, ${word(kind)},
            initcap(${word(name)}) || ' ' || g
          from ${upTo(count)}`,
      ),
      sql` union all `,
    )}`,
};

// Nearly everyone is in one team, a few in none and a few in two, one of them through a sync.
const members: Section = {
  name: 'unit members',
  write: ({ company, org }) => {
    const team = (purpose: string) => idOf(company, 'team', pick(purpose, g, teamsOf(company)));
    return sql`
      insert into org_unit_members (organisation_id, user_id, org_unit_id, source)
      select ${org}, ${idOf(company, 'person', g)}, ${team('team')}, 'manual'
      from ${upTo(company.people)} where not ${chance('no team', g, 3)}
      union all
      select ${org}, ${idOf(company, 'person', g)}, ${team('second team')}, 'import'
      from ${upTo(company.people)} where ${chance('two teams', g, 4)}`;
  },
};

// Each unit has one manager, somebody of the company.
const managers: Section = {
  name: 'managers of units',
  write: ({ company, org }: Made) => sql`
    insert into role_assignments (organisation_id, user_id, role, org_unit_id)
    select ${org}, ${idOf(company, 'person', pick('manager', sql`u.id`, company.people))},
      'manager', u.id
    from org_units u where u.organisation_id = ${org}`,
};

const groups: Section = {
  name: 'groups',
  write: ({ company, org }) => sql`
    insert into groups (id, organisation_id, name)
    select ${idOf(company, 'group', g)}, ${org}, 'Group ' || g from ${upTo(company.groups)}`,
};

const GROUPS_EACH = 3;

const groupMembers: Section = {
  name: 'group members',
  write: ({ company, org }) => sql`
    insert into group_members (organisation_id, user_id, group_id)
    select ${org}, ${idOf(company, 'person', g)},
      ${idOf(company, 'group', pick('group', sql`g || '.' || nth`, company.groups))}
    from ${upTo(company.people)}, generate_series(1, ${whole(GROUPS_EACH)}) nth
    on conflict do nothing`,
};

export const TREE: readonly Section[] = [units, members, managers, groups, groupMembers];
