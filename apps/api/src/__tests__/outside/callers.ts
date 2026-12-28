import { permissionsOf, unitPermissionsOf, type RoleName } from '@open-lms/contracts';
import { type Principal } from '../../auth/principal.js';
import { type Things } from '../isolation/things.js';

interface Caller {
  /** Roles over the whole company. */
  company: RoleName[];
  /** Roles over the caller's own team. */
  team: RoleName[];
  /** One read that this caller is there for. */
  reads: string;
  /** Reads that are answered with "not found", by a rule of their own. */
  notFound?: string[];
}

/** Each has a part of the company, and nothing outside it is told to them. */
export const CALLERS = {
  learner: { company: [], team: [], reads: 'GET /me/courses' },
  lead: {
    company: [],
    team: ['manager'],
    reads: 'GET /progress/learners/export',
    // Groups are only for who may read everybody's name.
    notFound: [
      'GET /progress/courses/:courseId/lessons (3)',
      'GET /progress/courses/:courseId/learners (4)',
      'GET /progress/courses/:courseId/learners/export (3)',
    ],
  },
  author: { company: ['author'], team: [], reads: 'GET /courses' },
} satisfies Record<string, Caller>;
export type Name = keyof typeof CALLERS;
export const NAMES = Object.keys(CALLERS) as Name[];

/** Sees everything, and so has to see what the others must not. */
const ADMIN: Caller = { company: ['admin'], team: [], reads: 'GET /people' };

/** The same person each time, who also has courses. Only the roles differ. */
export function principalOf(
  who: Name | 'admin',
  organisationId: string,
  { lead, unit }: Things,
): Principal {
  const { company, team }: Caller = who === 'admin' ? ADMIN : CALLERS[who];
  return {
    id: lead,
    organisationId,
    email: 'caller@example.test',
    displayName: 'Caller',
    roles: company,
    permissions: permissionsOf(company),
    unitRoles: team.map((role) => ({
      orgUnitId: unit,
      role,
      permissions: unitPermissionsOf(role),
    })),
  };
}
