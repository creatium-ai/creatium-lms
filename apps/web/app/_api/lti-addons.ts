import 'server-only';
import {
  AddonRead,
  InstalledAddon,
  LessonAddons,
  type AddonPausedBody,
  type InstallAddonBody,
  type UpdateAddonBody,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';

const ADDONS = '/admin/lti/addons';

/** The kinds of lesson that add-ons bring, for who makes courses. */
export const fetchLessonAddons = (session?: ApiSession): Promise<ApiResult<LessonAddons>> =>
  callAdminApi({ path: '/lesson-addons', shape: LessonAddons }, session);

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

/** Another file of an add-on that is there. */
export const updateAddon = (
  body: UpdateAddonBody,
  session?: ApiSession,
): Promise<ApiResult<InstalledAddon>> =>
  callAdminApi({ method: 'PUT', path: ADDONS, body, shape: InstalledAddon }, session);

// The API answers with no body, which reads as null.
export const pauseAddon = (
  id: string,
  body: AddonPausedBody,
  session?: ApiSession,
): Promise<ApiResult<null>> =>
  callAdminApi(
    { method: 'PUT', path: `${ADDONS}/${encodeURIComponent(id)}/paused`, body, shape: z.null() },
    session,
  );
