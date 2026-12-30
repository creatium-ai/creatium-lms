import 'server-only';
import {
  OwnField,
  OwnFieldList,
  OwnFieldUse,
  type NewOwnFieldBody,
  type OwnFieldChangesBody,
  type OwnFieldOrderBody,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';

const FIELDS = '/own-fields';
const one = (id: string): string => `${FIELDS}/${encodeURIComponent(id)}`;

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

export const changeOwnField = (
  id: string,
  body: OwnFieldChangesBody,
  session?: ApiSession,
): Promise<ApiResult<OwnField>> =>
  callAdminApi({ method: 'PATCH', path: one(id), body, shape: OwnField }, session);

/** How many people have something in a field, and what stands for exactly them. */
export const fetchOwnFieldUse = (
  id: string,
  session?: ApiSession,
): Promise<ApiResult<OwnFieldUse>> =>
  callAdminApi({ path: `${one(id)}/use`, shape: OwnFieldUse }, session);

/** Deletes a field as it was seen, with what exactly the people of `peopleHash` have in it. */
export const deleteOwnField = (
  id: string,
  { revision, peopleHash }: { revision: number; peopleHash?: string },
  session?: ApiSession,
): Promise<ApiResult<null>> =>
  callAdminApi(
    {
      method: 'DELETE',
      path: one(id),
      query: { revision: String(revision), seenPeopleHash: peopleHash },
      shape: z.null(),
    },
    session,
  );
