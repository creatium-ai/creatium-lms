import { adminData } from '../../../../../_guard/admin-data';
import { exportRefused } from '../../export/export-learners';
import { exportGradebook } from './export-gradebook';

export const dynamic = 'force-dynamic';

export const GET = adminData('analytics', exportGradebook, exportRefused);
