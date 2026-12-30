import 'server-only';
import {
  OwnField,
  OwnFieldList,
  type NewOwnFieldBody,
  type OwnFieldOrderBody,
} from '@open-lms/contracts';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';

const FIELDS = '/own-fields';

/** The company's own fields about people, in its order: those the signed-in person may see. */
export const fetchOwnFields = (session?: ApiSession): Promise<ApiResult<OwnFieldList>> =>
  callAdminApi({ path: FIELDS, query: { about: 'person' }, shape: OwnFieldList }, session);

export const createOwnField = (
  body: NewOwnFieldBody,
  session?: ApiSession,
): Promise<ApiResult<OwnField>> =>
  callAdminApi({ method: 'POST', path: FIELDS, body, shape: OwnField }, session);

export const orderOwnFields = (
  body: OwnFieldOrderBody,
  session?: ApiSession,
): Promise<ApiResult<OwnFieldList>> =>
  callAdminApi({ method: 'PUT', path: `${FIELDS}/order`, body, shape: OwnFieldList }, session);
