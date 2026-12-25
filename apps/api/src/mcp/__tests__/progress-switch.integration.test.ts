import { schema } from '@open-lms/db';
import { seedCourse, seedPerson } from '@open-lms/db/testing';
import { place } from '../../__tests__/org-tree-world.js';
import { describeSwitch } from './switch-cases.js';

const TOOLS = [
  'get_progress_summary',
  'list_course_progress',
  'list_course_learners',
  'get_person_progress',
  'list_team_progress',
] as const;

describeSwitch({
  group: 'progress',
  tools: TOOLS,
  ofATeam: TOOLS,
  theirs: /Ada|Fire safety|Sales/,
  seed: async ({ db }, { org: organisationId, sales }) => {
    const userId = await seedPerson(db, organisationId, { displayName: 'Ada', status: 'active' });
    await place(db, organisationId, sales, userId);
    const courseId = await seedCourse(db, organisationId, { title: 'Fire safety' });
    await db.insert(schema.enrolments).values({ organisationId, userId, courseId });
    return {
      get_progress_summary: { unit: sales },
      list_course_progress: {},
      list_course_learners: { courseId },
      get_person_progress: { id: userId },
      list_team_progress: { parentId: sales },
    };
  },
});
