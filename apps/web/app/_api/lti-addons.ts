import 'server-only';
import {
  AddonRead,
  InstalledAddon,
  type AddonPausedBody,
  type InstallAddonBody,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';

const ADDONS = '/admin/lti/addons';

/** What is in the file of an add-on. Nothing is added. */
export const readAddon = (
  body: Pick<InstallAddonBody, 'file'>,
  session?: ApiSession,
): Promise<ApiResult<AddonRead>> =>
  callAdminApi({ method: 'POST', path: `${ADDONS}/read`, body, shape: AddonRead }, session);

export const installAddon = (
  body: InstallAddonBody,
  session?: ApiSession,
): Promise<ApiResult<InstalledAddon>> =>
  callAdminApi({ method: 'POST', path: ADDONS, body, shape: InstalledAddon }, session);

// The API answers with no body, which reads as null.
export const pauseAddon = (
  id: string,
  body: z.infer<typeof AddonPausedBody>,
  session?: ApiSession,
): Promise<ApiResult<null>> =>
  callAdminApi(
    { method: 'PUT', path: `${ADDONS}/${encodeURIComponent(id)}/paused`, body, shape: z.null() },
    session,
  );
