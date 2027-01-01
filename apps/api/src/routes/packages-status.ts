import { PackagesStatusResponse } from '@open-lms/contracts';
import { type Api } from '../http/route.js';

/**
 * Whether this server takes SCORM and cmi5 packages, so the screens do not offer what an upload
 * would refuse. Never where they play: only that they do.
 */
export function registerPackagesStatusRoute(
  api: Api,
  status: Required<PackagesStatusResponse>,
): void {
  api.route({
    method: 'get',
    path: '/packages/status',
    access: 'courses.manage',
    response: PackagesStatusResponse,
    handler: () => status,
  });
}
