import { type PeoplePolicy } from '@open-lms/db';
import { z } from 'zod';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';

export const PATH = '/me/connectors';
export const ONE = `${PATH}/:provider`;
export const params = z.object({ provider: z.string().max(64) });

// Everyone may act on their own account, so no role is asked for; someone deactivated is refused
// before a policy is. Nothing here touches another person, so the rest always answers no.
export const OWN: PeoplePolicy = {
  mayAct: () => true,
  mayManage: () => false,
  mayAssign: () => false,
  canManageRoles: () => false,
  protectedRole: '',
  keptRoles: [],
};

export const forbidden = () => new ApiError('forbidden', 'You are not allowed to do this');
export const notConnected = () => new ApiError('not_found', 'You have not connected this');
export const notOffered = () => new ApiError('not_found', 'Your organisation has not set this up');
export const refused = (message: string) => new ApiError('validation_failed', message);
export const personOf = ({ organisationId, id }: Principal) => ({ organisationId, userId: id });
