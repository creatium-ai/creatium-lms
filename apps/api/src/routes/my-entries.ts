import {
  AddEntryBody,
  AttemptParams,
  ChangeEntryBody,
  CollectionEntries,
  CollectionEntry,
  ENTRIES_FULL,
  EntriesQuery,
  MyEntryParams,
} from '@open-lms/contracts';
import {
  addEntry,
  changeEntry,
  type Database,
  type EntryRefusal,
  type EntryResult,
  listMyEntries,
  MAX_ENTRIES_EACH,
  removeMyEntry,
} from '@open-lms/db';
import { z } from 'zod';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { ApiError } from '../errors.js';
import { type Principal } from '../auth/principal.js';
import { type Log } from '../http/request-context.js';
import { type Api } from '../http/route.js';
import { afterLearning, giveNextIn } from '../next-courses/give.js';
import { EnrolmentListKey } from './course-shapes.js';
import { checkedWith, toMyEntry } from './entry-shapes.js';
import { REFUSED } from './learning-refusals.js';

const PATH = '/me/attempts/:attemptId/entries';
const ONE = `${PATH}/:entryId`;

const NOT_SAVED: Record<EntryRefusal, () => ApiError> = {
  ...REFUSED,
  not_collection: () => new ApiError('conflict', 'This lesson is not a collection'),
  no_entry: () => new ApiError('not_found', 'There is no such entry of yours'),
  unfit: () => new ApiError('conflict', 'The form changed just now, so nothing was saved'),
  changed: () => new ApiError('conflict', 'This changed just now, so nothing was saved'),
  full: () =>
    new ApiError('conflict', 'You have as many entries here as one person can add', [
      { path: ENTRIES_FULL, message: `At most ${MAX_ENTRIES_EACH}` },
    ]),
};

const ownerOf = ({ organisationId, id: userId }: Principal, params: { attemptId: string }) => ({
  organisationId,
  userId,
  ...params,
});

async function toSaved(db: Database, log: Log, userId: string, result: EntryResult) {
  if (result.status !== 'saved') {
    throw NOT_SAVED[result.status]();
  }
  await afterLearning(log, result.events, giveNextIn(db));
  return toMyEntry(result.entry, userId);
}

function registerReading(api: Api, db: () => Database): void {
  /** What I may read of a collection: what was let in, and all of my own. */
  api.route({
    method: 'get',
    path: PATH,
    access: 'signed-in',
    params: AttemptParams,
    query: EntriesQuery,
    response: CollectionEntries,
    errors: ['not_found', 'conflict', 'opens_after'],
    handler: async ({ principal, params, query: { cursor, ...query } }) => {
      const after = decodeCursor(EnrolmentListKey, cursor);
      const result = await listMyEntries(db(), ownerOf(principal, params), { ...query, after });
      if (result.status !== 'found') {
        throw NOT_SAVED[result.status]();
      }
      const { page, counted } = result;
      const items = page.items.map((found) => toMyEntry(found, principal.id));
      return { items, nextCursor: encodeCursor(page.next), counted };
    },
  });
}

function registerWriting(api: Api, db: () => Database): void {
  api.route({
    method: 'post',
    path: PATH,
    access: 'signed-in',
    params: AttemptParams,
    body: AddEntryBody,
    response: CollectionEntry,
    errors: ['not_found', 'conflict', 'opens_after'],
    handler: async ({ principal, params, body, log }) => {
      const { id, answers, seenBy } = body;
      const sent = { ...ownerOf(principal, params), id, seenBy, check: checkedWith(answers) };
      return toSaved(db(), log, principal.id, await addEntry(db(), sent));
    },
  });

  api.route({
    method: 'put',
    path: ONE,
    access: 'signed-in',
    params: MyEntryParams,
    body: ChangeEntryBody,
    response: CollectionEntry,
    errors: ['not_found', 'conflict', 'opens_after'],
    handler: async ({ principal, params, body, log }) => {
      const { answers, seenBy } = body;
      const asked = Object.keys(answers);
      const sent = { was: new Date(body.was), seenBy, asked, check: checkedWith(answers) };
      const entry = { ...ownerOf(principal, params), entryId: params.entryId, ...sent };
      return toSaved(db(), log, principal.id, await changeEntry(db(), entry));
    },
  });
}

/** The entries of a collection, for whoever takes the course. An attempt of anyone else is not there. */
export function registerMyEntries(api: Api, db: () => Database): void {
  registerReading(api, db);
  registerWriting(api, db);

  api.route({
    method: 'delete',
    path: ONE,
    access: 'signed-in',
    params: MyEntryParams,
    response: z.null(),
    status: 204,
    errors: ['not_found', 'conflict', 'opens_after'],
    handler: async ({ principal, params }) => {
      const owner = ownerOf(principal, params);
      const { status } = await removeMyEntry(db(), { ...owner, entryId: params.entryId });
      if (status !== 'removed') {
        throw NOT_SAVED[status]();
      }
      return null;
    },
  });
}
