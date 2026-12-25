import 'server-only';
import {
  CreatiumCheckResult,
  CreatiumSettings,
  type CreatiumCheckBody,
  type CreatiumKeyBody,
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

export const removeCreatiumKey = (session?: ApiSession): Settings =>
  callAdminApi({ method: 'DELETE', path: PATH, shape }, session);

/** Has the API ask Creatium whether the key works. Saves nothing. */
export const checkCreatiumKey = (
  body: CreatiumCheckBody,
  session?: ApiSession,
): Promise<ApiResult<CreatiumCheckResult>> =>
  callAdminApi(
    { method: 'POST', path: `${PATH}/check`, body, shape: CreatiumCheckResult },
    session,
  );
