import { ROLE_PERMISSIONS } from '@open-lms/contracts';
import type { Me } from '../../../../_api/me';

const READS = 'progress.read';

/** Whoever reads the gradebook may correct it, unless they only audit. The API decides. */
export const mayCorrect = ({ roles, unitRoles = [] }: Pick<Me, 'roles' | 'unitRoles'>): boolean =>
  roles.some((role) => role !== 'auditor' && ROLE_PERMISSIONS[role].includes(READS)) ||
  unitRoles.some(({ permissions }) => permissions.includes(READS));
