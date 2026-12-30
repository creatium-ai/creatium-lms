import 'server-only';
import {
  CreatiumCheckResult,
  CreatiumSettings,
  type CreatiumCheckBody,
  type CreatiumKeyBody,
  type SeenTime,
} from '@open-lms/contracts';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';

const PATH = '/admin/creatium';
const shape = CreatiumSettings;
type Settings = Promise<ApiResult<CreatiumSettings>>;

/** Whether a Creatium key is saved, and its last four characters. Never the key. */
export const fetchCreatium = (session?: ApiSession): Settings =>
  callAdminApi({ path: PATH, shape }, session);

export const saveCreatiumKey = (body: CreatiumKeyBody, session?: ApiSession): Settings =>
  callAdminApi({ method: 'PUT', path: PATH, body, shape }, session);

/** Removes the key that was seen, and not one that took its place since. */
export const removeCreatiumKey = (seenChangedAt: SeenTime, session?: ApiSession): Settings => {
  const path = `${PATH}?${new URLSearchParams({ seenChangedAt })}`;
  return callAdminApi({ method: 'DELETE', path, shape }, session);
};

/** Has the API ask Creatium whether the key works. Saves nothing. */
export const checkCreatiumKey = (
  body: CreatiumCheckBody,
  session?: ApiSession,
): Promise<ApiResult<CreatiumCheckResult>> =>
  callAdminApi(
    { method: 'POST', path: `${PATH}/check`, body, shape: CreatiumCheckResult },
    session,
  );
