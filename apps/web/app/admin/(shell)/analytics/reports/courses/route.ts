import { adminData } from '../../../../_guard/admin-data';
import { findReportCourses } from '../_state/courses';

export const dynamic = 'force-dynamic';

export const GET = adminData('analytics', findReportCourses, () => ({ kind: 'failed' }));
