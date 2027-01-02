import { z } from 'zod';

const Id = z.guid().toLowerCase();

/** The days a person can have started on. */
export const START_DATE_LIMITS = { first: '1900-01-01', last: '2999-12-31' } as const;
export const StartDate = z.iso
  .date()
  .refine(
    (day) => day >= START_DATE_LIMITS.first && day <= START_DATE_LIMITS.last,
    `A day from ${START_DATE_LIMITS.first} to ${START_DATE_LIMITS.last}`,
  );

/**
 * The one colleague somebody reports to. It gives nobody access to anything: who may see whom comes
 * from roles, such as the manager of a team.
 */
export const DirectManager = z.object({
  id: z.guid(),
  displayName: z.string().nullable(),
  email: z.string(),
  /** `deactivated`: they left. They stay recorded until somebody else is chosen. */
  status: z.enum(['invited', 'active', 'deactivated']),
});
export type DirectManager = z.infer<typeof DirectManager>;

/** What the company keeps about the work of a person. */
export const WorkDetails = z.object({
  directManager: DirectManager.nullable(),
  /** Their first day at the company, such as `2026-12-28`. */
  startDate: z.string().nullable(),
});
export type WorkDetails = z.infer<typeof WorkDetails>;

/** A change of these. What is left out stays, and null takes it away. */
export const WORK_CHANGES = {
  directManagerId: Id.nullable().optional(),
  startDate: StartDate.nullable().optional(),
};
/** What the sender saw of them. */
export const WORK_SEEN = {
  directManagerId: Id.nullable().optional(),
  startDate: z.string().nullable().optional(),
};

/** Why somebody cannot be the direct manager: the `path` of the detail of the 409. */
export const DIRECT_MANAGER_PROBLEMS = {
  /** Nobody is their own. */
  self: 'direct_manager.self',
  /** The person is, over one or more others, the manager of the one chosen. */
  loop: 'direct_manager.loop',
  /** There is no such person, or they are deactivated. */
  gone: 'direct_manager.gone',
} as const;
