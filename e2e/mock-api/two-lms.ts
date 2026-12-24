// The LMSs of the one mock person who has more than one.
import type { MyLmsList } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { PEOPLE } from './personas.ts';

const LIST: MyLmsList = {
  items: [
    {
      id: 'd4e5f6a7-1b2c-4d3e-8f4a-5b6c7d8e9f01',
      name: 'Cedar Health Training',
      slug: 'cedar-health',
      logo: null,
      roles: [],
      unitRoles: [],
      open: false,
    },
    {
      id: PEOPLE['two-lms'].organisationId,
      name: 'North School',
      slug: 'north-school',
      logo: null,
      roles: ['admin', 'author'],
      unitRoles: [],
      open: true,
    },
  ],
  canCreate: true,
};

export const answerTwoLms = (token: string): Answer =>
  token.startsWith('two-lms~') ? { status: 200, body: LIST } : failure('not_found');
