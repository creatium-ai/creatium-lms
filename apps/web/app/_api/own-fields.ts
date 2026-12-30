import 'server-only';
import { OwnFieldList } from '@open-lms/contracts';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';

/** The company's own fields about people, in its order: those the signed-in person may see. */
export const fetchOwnFields = (session?: ApiSession): Promise<ApiResult<OwnFieldList>> =>
  callAdminApi({ path: '/own-fields', query: { about: 'person' }, shape: OwnFieldList }, session);
