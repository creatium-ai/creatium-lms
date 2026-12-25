import { ROLES, permissionsOf, unitPermissionsOf, type McpToolGroup } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { TOOL_GROUPS } from '../tool-groups.data';

const ABOUT_PEOPLE = [
  ['people', 'people.read'],
  ['progress', 'progress.read'],
] as const satisfies readonly (readonly [McpToolGroup, string])[];
const EVERYONE = 'Company-wide managers and auditors see everyone.';

// A role held across the company reads everyone's data. Only one held over a team is limited to it.
describe.each(ABOUT_PEOPLE)('what an admin reads about the group %s', (group, permission) => {
  const line = TOOL_GROUPS[group].line.company;

  it('names each role that sees everyone, besides admins, who read this', () => {
    const everywhere = ROLES.filter((role) => permissionsOf([role]).includes(permission));
    expect(everywhere).toEqual(['it_admin', 'admin', 'manager', 'auditor']);
    expect(line).toContain(EVERYONE);
  });

  it('limits only who holds a role over a team, to it and those below', () => {
    const overTeams = ROLES.filter((role) => unitPermissionsOf(role).includes(permission));
    expect(overTeams).toEqual(['manager']);
    expect(line).toContain('Team managers see their teams and those below.');
    expect(line).not.toMatch(/only/i);
  });
});
