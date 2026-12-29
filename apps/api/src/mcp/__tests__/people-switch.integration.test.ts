import { schema } from '@open-lms/db';
import { seedPerson } from '@open-lms/db/testing';
import { place } from '../../__tests__/org-tree-world.js';
import { describeSwitch } from './switch-cases.js';

describeSwitch({
  group: 'people',
  tools: [
    'find_people',
    'get_person',
    'list_groups',
    'list_group_members',
    'list_teams',
    'list_team_members',
  ],
  ofATeam: ['find_people', 'get_person', 'list_teams', 'list_team_members'],
  theirs: /Ada|First aid|Sales/,
  seed: async ({ db }, { org: organisationId, sales }) => {
    const ada = await seedPerson(db, organisationId, { displayName: 'Ada', status: 'active' });
    await place(db, organisationId, sales, ada);
    const [group] = await db
      .insert(schema.groups)
      .values({ organisationId, name: 'First aid' })
      .returning({ id: schema.groups.id });
    await db.insert(schema.groupMembers).values({ organisationId, groupId: group.id, userId: ada });
    return {
      find_people: { q: 'ada' },
      get_person: { id: ada },
      list_groups: {},
      list_group_members: { id: group.id },
      list_teams: { parentId: sales },
      list_team_members: { id: sales },
    };
  },
});
