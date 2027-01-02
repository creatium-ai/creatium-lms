import {
  AddEntryBody,
  AttemptParams,
  ChangeEntryBody,
  CollectionEntries,
  CollectionEntry,
  ENTRIES_FULL,
  MyEntriesQuery,
  MyEntryParams,
  type MyLessonGroups,
} from '@open-lms/contracts';
import {
  addEntry,
  changeEntry,
  type Database,
  type EntryGroups,
  type EntryRefusal,
  type EntryResult,
  listMyEntries,
  MAX_ENTRIES_EACH,
  removeMyEntry,
} from '@open-lms/db';
import { z } from 'zod';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { ApiError } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { type Api } from '../http/route.js';
import { ownAttempt } from '../learning/own-attempt.js';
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

const toMyGroups = ({ mode, setId, items }: EntryGroups): MyLessonGroups => ({
  mode,
  setId,
  items: items.map(({ id, name, mine }) => ({ id, name, ...(mine && { mine }) })),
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
    query: MyEntriesQuery,
    response: CollectionEntries,
    errors: ['not_found', 'conflict', 'opens_after'],
    handler: async ({ principal, params, query: { cursor, group, ...query } }) => {
      const after = decodeCursor(EnrolmentListKey, cursor);
      const page = { ...query, groupId: group, after };
      const result = await listMyEntries(
        db(),
        await ownAttempt(db(), principal, params.attemptId),
        page,
      );
      if (result.status !== 'found') {
        throw NOT_SAVED[result.status]();
      }
      const { page: found, counted, groups } = result;
      const items = found.items.map((entry) => toMyEntry(entry, principal.id));
      const nextCursor = encodeCursor(found.next);
      return { items, nextCursor, counted, ...(groups && { groups: toMyGroups(groups) }) };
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
      const { answers, ...told } = body;
      const mine = await ownAttempt(db(), principal, params.attemptId);
      const sent = { ...mine, ...told, check: checkedWith(answers) };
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
      const { answers, was, ...told } = body;
      const asked = Object.keys(answers);
      const sent = { was: new Date(was), asked, check: checkedWith(answers) };
      const entry = {
        ...(await ownAttempt(db(), principal, params.attemptId)),
        entryId: params.entryId,
        ...told,
        ...sent,
      };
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
      const owner = await ownAttempt(db(), principal, params.attemptId);
      const { status } = await removeMyEntry(db(), { ...owner, entryId: params.entryId });
      if (status !== 'removed') {
        throw NOT_SAVED[status]();
      }
      return null;
    },
  });
}
