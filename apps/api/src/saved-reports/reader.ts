import { needsCode, NO_LONGER_GIVEN, permissionsOf, unitPermissionsOf } from '@open-lms/contracts';
import {
  type EmailReaderOf,
  type ReaderOf,
  type ReportReader,
  type SavedReportRow,
  type UnitScope,
} from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { adminMfaRequired } from '../auth/settings.js';
import { allows } from '../http/access.js';

const READS = 'progress.read';
// As `GET /groups`: only who sees everyone's names sees groups.
const SEES_GROUPS = 'people.read';
const MANAGES = 'platform.manage';

// An auditor opens what others share, and keeps nothing: they change nothing at all.
const keepsWith = (roles: readonly string[]): boolean =>
  permissionsOf(roles.filter((role) => role !== NO_LONGER_GIVEN)).includes(READS);

/** Whether the caller can have reports of their own. */
export const mayKeepReports = ({ roles, unitRoles = [] }: Principal): boolean =>
  keepsWith(roles) || unitRoles.some(({ permissions }) => permissions.includes(READS));

/** What the caller may read, as their sign-in says. */
export const readerFrom = (principal: Principal, scope: UnitScope): ReportReader => ({
  userId: principal.id,
  scope,
  groups: allows(SEES_GROUPS, principal),
  manages: allows(MANAGES, principal),
});

/** The same by the roles somebody holds at this moment. Undefined when they can keep no reports. */
export const readerNow: ReaderOf = ({ userId, organisationId }, roles) => {
  const everywhere = roles.filter(({ unitId }) => unitId === null).map(({ role }) => role);
  const units = roles.flatMap(({ role, unitId }) =>
    unitId !== null && unitPermissionsOf(role).includes(READS) ? [unitId] : [],
  );
  if (!keepsWith(everywhere) && units.length === 0) {
    return undefined;
  }
  const wide = permissionsOf(everywhere);
  return {
    userId,
    scope: { organisationId, units: wide.includes(READS) ? 'all' : units },
    groups: wide.includes(SEES_GROUPS),
    manages: wide.includes(MANAGES),
  };
};

/** The same for a request: of the roles held now only those that this sign-in gives. */
export const readerHere =
  ({ roles: given, unitRoles = [] }: Principal): ReaderOf =>
  (person, held) =>
    readerNow(
      person,
      held.filter(({ role, unitId }) =>
        unitId === null
          ? given.includes(role)
          : unitRoles.some((over) => over.orgUnitId === unitId && over.role === role),
      ),
    );

/** Whether this sign-in gives roles that need a one-time code, on an install that asks for one. */
export const givesCodeRoles = ({ roles }: Principal): boolean =>
  adminMfaRequired(process.env) && roles.some(needsCode);

/** Whether this sign-in shows everyone, and the emails of the report leave some of them out. */
export const emailsFewer = (
  principal: Pick<Principal, 'roles'>,
  { emailCodeRoles }: Pick<SavedReportRow, 'emailCodeRoles'>,
): boolean =>
  emailCodeRoles === false &&
  adminMfaRequired(process.env) &&
  keepsWith(principal.roles) &&
  !keepsWith(principal.roles.filter((role) => !needsCode(role)));

/** The same for an email: it follows the roles of the sign-in that turned it on. */
export const readerByEmail: EmailReaderOf =
  ({ codeRoles }) =>
  (person, held) =>
    readerNow(
      person,
      codeRoles || !adminMfaRequired(process.env)
        ? held
        : held.filter(({ role }) => !needsCode(role)),
    );
