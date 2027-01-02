import { z } from 'zod';
import { personClaims, type LaunchPerson } from './id-token.js';
import { LEARNER_ROLE } from './vocabulary.js';

/** The filters of a membership request (Names and Role Provisioning Services 2.0, 2.4). */
export const RosterQuery = z.object({
  role: z.string().max(255).optional(),
  /** The resource link: only who can open that lesson. */
  rlid: z.string().max(255).optional(),
  limit: z.coerce.number().int().min(1).optional(),
});
export type RosterQuery = z.infer<typeof RosterQuery>;

export interface RosterMember {
  /** The person's id for this tool only: the `sub` of their launches. */
  subject: string;
  person: LaunchPerson;
}

/** Whether a role filter asks for learners, by the whole name or the short one the spec allows. */
export const asksForLearners = (role: string | undefined): boolean =>
  role === undefined || role === 'Learner' || role === LEARNER_ROLE;

/** A page of the people in a course, as the service answers it. Everyone in it takes the course. */
export const membershipContainer = (
  url: string,
  context: { id: string; title: string },
  members: readonly RosterMember[],
) => ({
  id: url,
  context,
  members: members.map(({ subject, person }) => ({
    status: 'Active',
    user_id: subject,
    roles: [LEARNER_ROLE],
    ...personClaims(person),
  })),
});
