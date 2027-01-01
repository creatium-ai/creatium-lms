import 'server-only';
import { DomainJoinSettings, type DomainJoinChanges } from '@open-lms/contracts';
import { callAdminApi, telling } from './admin-call';

const path = '/admin/domain-join';

export const fetchDomainJoin = () => callAdminApi({ path, shape: DomainJoinSettings });

/** The API looks up a DNS record for each new domain before saving. */
export const updateDomainJoin = (body: DomainJoinChanges) =>
  telling(
    { path, method: 'PATCH', body, shape: DomainJoinSettings, timeoutMs: 30_000 },
    'too_many_requests',
    'wait',
  );
