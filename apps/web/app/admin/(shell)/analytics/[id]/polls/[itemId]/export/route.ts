import { adminData } from '../../../../../../_guard/admin-data';
import { exportPoll, exportRefused } from './export-poll';

export const dynamic = 'force-dynamic';

export const GET = adminData('analytics', exportPoll, exportRefused);
