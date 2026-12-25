import { adminData } from '../../../../_guard/admin-data';
import { exportLearners, exportRefused } from './export-learners';

export const dynamic = 'force-dynamic';

export const GET = adminData('analytics', exportLearners, exportRefused);
