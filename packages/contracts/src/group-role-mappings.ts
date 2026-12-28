import { z } from 'zod';
import { Role, UnitRole } from './access.js';
import { NO_INVISIBLE_CHARACTERS } from './groups.js';

// Match the full sign-in claim exactly. Trimming or case-folding could grant a different group.
const groupKey = z
  .string()
  .max(512)
  .regex(NO_INVISIBLE_CHARACTERS, 'Invisible characters are not allowed')
  .regex(
    /^[^\p{Cc}\p{Cs}\u2028\u2029]*$/u,
    'Use valid Unicode without control characters or line breaks',
  );

export const GroupPath = groupKey.refine(
  (path) =>
    path.startsWith('/') &&
    path
      .slice(1)
      .split('/')
      .every((name) => name.trim().length > 0),
  'Give the full group path, starting with / and with a name after each /',
);

// The alias cannot contain a colon. Everything after the second colon is the literal name.
export const SamlGroupKey = groupKey.regex(/^saml:[\w-]+:\s*\S/u, 'Use saml:<alias>:<group name>');

export const GroupRoleMappingParams = z.object({ id: z.guid() });
export type GroupRoleMappingParams = z.infer<typeof GroupRoleMappingParams>;

const fields = {
  groupPath: z.union([GroupPath, SamlGroupKey]),
  role: Role,
  orgUnitId: z.guid().nullable(),
};
const input = z.strictObject({ ...fields, orgUnitId: fields.orgUnitId.optional() });

// When PATCH supplies only one field, the database checks it against the other stored field.
function validScope({ role, orgUnitId }: Partial<z.infer<typeof input>>): boolean {
  return !orgUnitId || role === undefined || UnitRole.safeParse(role).success;
}
const scopeError = { path: ['role'], message: 'This role cannot be held over a unit' };

export const NewGroupRoleMappingBody = input.refine(validScope, scopeError);
export type NewGroupRoleMappingBody = z.infer<typeof NewGroupRoleMappingBody>;

/**
 * The role the sender saw the mapping give. A change or removal is refused when it gives another one
 * by now. Left out, nothing is compared.
 */
export const GroupRoleMappingSeen = z.strictObject({ seenRole: Role.optional() });
export type GroupRoleMappingSeen = z.infer<typeof GroupRoleMappingSeen>;

export const GroupRoleMappingChangesBody = input
  .partial()
  .extend(GroupRoleMappingSeen.shape)
  .refine(
    ({ seenRole: _seenRole, ...changes }) =>
      Object.values(changes).some((value) => value !== undefined),
    {
      message: 'Send at least one of groupPath, role or orgUnitId',
    },
  )
  .refine(validScope, scopeError);
export type GroupRoleMappingChangesBody = z.infer<typeof GroupRoleMappingChangesBody>;

const mapping = z.object({ id: z.guid(), ...fields, createdAt: z.iso.datetime() });
export const GroupRoleMapping = mapping.refine(validScope, scopeError);
export type GroupRoleMapping = z.infer<typeof GroupRoleMapping>;

/** `orgUnitName`: what the unit is called now. Left out without a unit, and by an older API. */
export const ListedGroupRoleMapping = mapping
  .extend({ orgUnitName: z.string().optional() })
  .refine(validScope, scopeError);
export type ListedGroupRoleMapping = z.infer<typeof ListedGroupRoleMapping>;

export const GroupRoleMappingList = z.object({ items: z.array(ListedGroupRoleMapping) });
export type GroupRoleMappingList = z.infer<typeof GroupRoleMappingList>;
