import { fetchRoleAssignmentsCsv } from '../../../../_api/people';
import { adminData } from '../../../_guard/admin-data';
import { csvAnswer, noFile } from '../../../_guard/csv-answer';

export const dynamic = 'force-dynamic';

const FORBIDDEN = 403;

const exportRoles = async () => csvAnswer(await fetchRoleAssignmentsCsv(), 'role-assignments.csv');
const refuse = () => noFile(FORBIDDEN);

export const GET = adminData('roles', exportRoles, refuse);
