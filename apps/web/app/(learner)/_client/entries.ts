import {
  CollectionEntries,
  CollectionEntry,
  type AddEntryBody,
  type ChangeEntryBody,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callLearnerApi, type ClientResult } from './learner-api';

const pathOf = (attemptId: string): string => `/me/attempts/${attemptId}/entries`;

export interface EntriesAsked {
  search: string;
  /** Only what the people of this group added. */
  group?: string;
  cursor?: string;
}

export function readEntries(
  attemptId: string,
  { search, group, cursor }: EntriesAsked,
): Promise<ClientResult<CollectionEntries>> {
  const asked = new URLSearchParams({
    ...(search && { search }),
    ...(group && { group }),
    ...(cursor && { cursor }),
  });
  const query = asked.size > 0 ? `?${asked}` : '';
  return callLearnerApi({
    method: 'GET',
    path: `${pathOf(attemptId)}${query}`,
    shape: CollectionEntries,
  });
}

export const addEntry = (
  attemptId: string,
  body: AddEntryBody,
): Promise<ClientResult<CollectionEntry>> =>
  callLearnerApi({ method: 'POST', path: pathOf(attemptId), body, shape: CollectionEntry });

export const changeEntry = (
  attemptId: string,
  entryId: string,
  body: ChangeEntryBody,
): Promise<ClientResult<CollectionEntry>> =>
  callLearnerApi({
    method: 'PUT',
    path: `${pathOf(attemptId)}/${entryId}`,
    body,
    shape: CollectionEntry,
  });

export const removeEntry = (attemptId: string, entryId: string): Promise<ClientResult<null>> =>
  callLearnerApi({
    method: 'DELETE',
    path: `${pathOf(attemptId)}/${entryId}`,
    shape: z.null(),
  });
