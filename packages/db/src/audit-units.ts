import { type Deleted, deleted } from './audit-names.js';
import { id, oneOf } from './audit-roles.js';

const UNIT_FIELDS = ['name', 'kind', 'parentId'] as const;
export type UnitField = (typeof UNIT_FIELDS)[number];
type UnitChange = { changed: UnitField[] };
type InUnit = { unitId: string };

export interface UnitAuditDetails {
  'job_role.created': Record<string, never>;
  'job_role.renamed': Record<string, never>;
  'job_role.deleted': Deleted;
  'job_role.targets_updated': Record<string, never>;
  'person.job_title_changed': Record<string, never>;
  /** What was said and agreed is kept with the plan. */
  'person.skill_plan_changed': Record<string, never>;
  'unit.created': Record<string, never>;
  'unit.updated': UnitChange;
  'unit.deleted': Deleted;
  'unit.member_added': InUnit;
  'unit.member_removed': InUnit;
}

const none = (): Record<string, never> => ({});
const inUnit = (given: InUnit): InUnit => ({ unitId: id(given.unitId) });

/** What a unit record keeps: the changed fields, the unit a person is in, or a deleted name. */
export const UNIT_DETAILS: {
  [A in keyof UnitAuditDetails]: (given: UnitAuditDetails[A]) => UnitAuditDetails[A];
} = {
  'job_role.created': none,
  'job_role.renamed': none,
  'job_role.deleted': deleted,
  'job_role.targets_updated': none,
  'person.job_title_changed': none,
  'person.skill_plan_changed': none,
  'unit.created': none,
  'unit.updated': (given) => ({
    changed: given.changed.map((field) => oneOf(UNIT_FIELDS, field, 'a changed field')),
  }),
  'unit.deleted': deleted,
  'unit.member_added': inUnit,
  'unit.member_removed': inUnit,
};

export const UNIT_TARGETS: Record<keyof UnitAuditDetails, string> = {
  'job_role.created': 'job_role',
  'job_role.renamed': 'job_role',
  'job_role.deleted': 'job_role',
  'job_role.targets_updated': 'job_role',
  'person.job_title_changed': 'person',
  'person.skill_plan_changed': 'person',
  'unit.created': 'unit',
  'unit.updated': 'unit',
  'unit.deleted': 'unit',
  // About the person, as a role across the organisation is: the unit is in the details.
  'unit.member_added': 'person',
  'unit.member_removed': 'person',
};
