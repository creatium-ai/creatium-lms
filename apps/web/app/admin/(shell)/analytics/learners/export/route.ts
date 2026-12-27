import { adminData } from '../../../../_guard/admin-data';
import { noFile } from '../../../../_guard/csv-answer';
import { exportAllLearners } from './export-all-learners';

export const dynamic = 'force-dynamic';

const FORBIDDEN = 403;

export const GET = adminData('analytics', exportAllLearners, () => noFile(FORBIDDEN));
