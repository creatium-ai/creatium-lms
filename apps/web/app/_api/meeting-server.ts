import 'server-only';
import {
  MeetingCheckResult,
  type MeetingServerBody,
  MeetingServerSettings,
  type SeenTime,
} from '@open-lms/contracts';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';

const PATH = '/admin/meeting-server';
const shape = MeetingServerSettings;
type Settings = Promise<ApiResult<MeetingServerSettings>>;

/** Which meeting server is connected. Never its secret. */
export const fetchMeetingServer = (session?: ApiSession): Settings =>
  callAdminApi({ path: PATH, shape }, session);

export const saveMeetingServer = (body: MeetingServerBody, session?: ApiSession): Settings =>
  callAdminApi({ method: 'PUT', path: PATH, body, shape }, session);

/** Removes the server that was seen, and not one that took its place since. */
export const removeMeetingServer = (seenChangedAt: SeenTime, session?: ApiSession): Settings => {
  const path = `${PATH}?${new URLSearchParams({ seenChangedAt })}`;
  return callAdminApi({ method: 'DELETE', path, shape }, session);
};

/** Has the API ask the server whether the secret works. Saves nothing. */
export const checkMeetingServer = (
  body: MeetingServerBody,
  session?: ApiSession,
): Promise<ApiResult<MeetingCheckResult>> =>
  callAdminApi({ method: 'POST', path: `${PATH}/check`, body, shape: MeetingCheckResult }, session);
