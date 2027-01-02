import 'server-only';
import {
  ChoiceStart,
  ChoiceResult,
  LtiTool,
  LtiToolCheck,
  LtiToolChoices,
  LtiToolList,
  type LtiToolChange,
  type AddLtiToolBody,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi, telling, type ApiResult, type ApiSession, type Told } from './admin-call';

const TOOLS = '/admin/lti/tools';
const one = (id: string): string => `${TOOLS}/${encodeURIComponent(id)}`;

/** Every outside tool by name. `off`: this server is not set up for outside tools. */
export const fetchLtiTools = (session?: ApiSession): Promise<Told<LtiToolList, 'off'>> =>
  telling({ method: 'GET', path: TOOLS, shape: LtiToolList }, 'lti_unavailable', 'off', session);

/** The tools a course author can choose from: only their names. */
export const fetchToolChoices = (session?: ApiSession): Promise<ApiResult<LtiToolChoices>> =>
  callAdminApi({ method: 'GET', path: '/lti-tools', shape: LtiToolChoices }, session);

export const createLtiTool = (
  body: AddLtiToolBody,
  session?: ApiSession,
): Promise<ApiResult<LtiTool>> =>
  callAdminApi({ method: 'POST', path: TOOLS, body, shape: LtiTool }, session);

export const changeLtiTool = (
  id: string,
  body: LtiToolChange,
  session?: ApiSession,
): Promise<ApiResult<LtiTool>> =>
  callAdminApi({ method: 'PATCH', path: one(id), body, shape: LtiTool }, session);

// The API answers a removal with no body, which reads as null.
export const removeLtiTool = (
  id: string,
  seenUpdatedAt: string,
  session?: ApiSession,
): Promise<ApiResult<null>> => {
  const path = `${one(id)}?seenUpdatedAt=${encodeURIComponent(seenUpdatedAt)}`;
  return callAdminApi({ method: 'DELETE', path, shape: z.null() }, session);
};

/** Has the API call the tool's addresses. `too_many`: it did so too often in the last minute. */
export const testLtiTool = (
  id: string,
  session?: ApiSession,
): Promise<Told<LtiToolCheck, 'too_many'>> =>
  telling(
    { method: 'POST', path: `${one(id)}/test`, shape: LtiToolCheck },
    'too_many_requests',
    'too_many',
    session,
  );

export const startChoice = (id: string) =>
  callAdminApi({
    method: 'POST',
    path: '/lti-tools/' + encodeURIComponent(id) + '/choices',
    shape: ChoiceStart,
  });
export const readChoice = (id: string) =>
  callAdminApi({ path: '/lti-choices/' + encodeURIComponent(id), shape: ChoiceResult });
