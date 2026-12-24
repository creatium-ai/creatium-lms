import 'server-only';
import { PackagesStatusResponse } from '@open-lms/contracts';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';

/** Whether this install takes SCORM and cmi5 packages. Where it does not, each upload is refused. */
export const fetchPackagesStatus = (
  session?: ApiSession,
): Promise<ApiResult<PackagesStatusResponse>> =>
  callAdminApi({ path: '/packages/status', shape: PackagesStatusResponse }, session);
