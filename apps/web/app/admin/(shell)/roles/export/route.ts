import { fetchRoleAssignmentsCsv } from '../../../../_api/people';
import { adminData } from '../../../_guard/admin-data';
import { csvAnswer, noFile } from '../../../_guard/csv-answer';

export const dynamic = 'force-dynamic';

const FORBIDDEN = 403;

export const GET = adminData(
  'roles',
  async () => csvAnswer(await fetchRoleAssignmentsCsv(), 'role-assignments.csv'),
  () => noFile(FORBIDDEN),
);
