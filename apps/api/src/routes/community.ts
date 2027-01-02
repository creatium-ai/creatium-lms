import {
  CommunityParams,
  CommunityPost,
  CommunityPosts,
  CommunityQuery,
  CommunityRepliesQuery,
  CommunityWritten,
  CreateCommunityPostBody,
  CreateCommunityReplyBody,
  EditCommunityBody,
  isCursorTime,
} from '@open-lms/contracts';
import {
  createCommunityPost,
  createCommunityReply,
  type Database,
  deleteCommunityPost,
  editCommunityPost,
  listCommunityPosts,
  pinnedCommunityPosts,
  readCommunityPost,
  reportCommunityPost,
} from '@open-lms/db';
import { z } from 'zod';
import { changedMeanwhile } from '../http/changed-meanwhile.js';
import { decodeCursor, encodeCursor } from '../http/cursor.js';
import { type Api } from '../http/route.js';
import {
  communityMe,
  courseOf,
  moderates,
  noSuchPost,
  requireCommunity,
  tooManyPosts,
  writtenOr,
} from './community-access.js';
import { registerCommunityAdmin } from './community-admin.js';

type UseDb = () => Database;

const MINE = '/me/community';
const ONE = `${MINE}/:id`;
const access = 'signed-in';
const NOT_FOUND = 'not_found';
const TOO_MANY = 'too_many_requests';
const none = { response: z.undefined(), status: 204 } as const;

const Cursor = z.strictObject({ at: z.string().refine(isCursorTime), id: z.guid() });
const after = (cursor: string | undefined) => decodeCursor(Cursor, cursor);
/** One row more than a page was read, which says whether there is a next page. */
function pageOf<T extends { id: string }>(rows: T[], limit: number, at: (row: T) => string) {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  const nextCursor =
    last && rows.length > limit ? encodeCursor({ at: at(last), id: last.id }) : null;
  return { items, nextCursor };
}

function registerList(api: Api, db: UseDb): void {
  /**
   * One space: of the whole company, or of the course that is asked for. The pinned posts come with
   * the first page alone.
   */
  api.route({
    method: 'get',
    path: MINE,
    access,
    query: CommunityQuery,
    response: CommunityPosts,
    errors: [NOT_FOUND],
    handler: async ({ principal, query }) => {
      await requireCommunity(db(), principal);
      const me = communityMe(principal);
      const { limit, cursor, search, courseId } = query;
      const course = courseId === undefined ? undefined : await courseOf(db(), me, courseId);
      const asked = { limit: limit + 1, after: after(cursor), search, courseId };
      const isFirst = cursor === undefined && search === undefined;
      const [rows, pinned] = await Promise.all([
        listCommunityPosts(db(), me, asked),
        isFirst ? pinnedCommunityPosts(db(), me, courseId) : [],
      ]);
      const page = pageOf(rows, limit, ({ activeAt }) => activeAt);
      return { course, moderates: moderates(principal, course), pinned, ...page };
    },
  });
}

function registerPost(api: Api, db: UseDb): void {
  api.route({
    method: 'get',
    path: ONE,
    access,
    params: CommunityParams,
    query: CommunityRepliesQuery,
    response: CommunityPost,
    errors: [NOT_FOUND],
    handler: async ({ principal, params, query }) => {
      await requireCommunity(db(), principal);
      const asked = { id: params.id, limit: query.limit + 1, after: after(query.cursor) };
      const post = await readCommunityPost(db(), communityMe(principal), asked);
      if (!post) {
        throw noSuchPost();
      }
      const page = pageOf(post.items, query.limit, ({ at }) => at);
      const course = post.course ?? undefined;
      return { ...post, course, moderates: moderates(principal, course), ...page };
    },
  });
}

function registerWriting(api: Api, db: UseDb): void {
  /** Who may write is asked again for every post, in the change itself. */
  api.route({
    method: 'post',
    path: MINE,
    access,
    body: CreateCommunityPostBody,
    response: CommunityWritten,
    status: 201,
    errors: [NOT_FOUND, 'conflict', TOO_MANY],
    handler: async ({ principal, body }) =>
      writtenOr(await createCommunityPost(db(), communityMe(principal), body), body.id),
  });

  api.route({
    method: 'post',
    path: `${ONE}/replies`,
    access,
    params: CommunityParams,
    body: CreateCommunityReplyBody,
    response: CommunityWritten,
    status: 201,
    errors: [NOT_FOUND, 'conflict', TOO_MANY],
    handler: async ({ principal, params, body }) =>
      writtenOr(
        await createCommunityReply(db(), communityMe(principal), { ...body, postId: params.id }),
        body.id,
      ),
  });
}

/** What somebody changes in what they wrote, a post or a reply. Nobody else can. */
function registerOwn(api: Api, db: UseDb): void {
  api.route({
    method: 'put',
    path: ONE,
    access,
    params: CommunityParams,
    body: EditCommunityBody,
    ...none,
    errors: [NOT_FOUND, 'conflict'],
    handler: async ({ principal, params, body }) => {
      const outcome = await editCommunityPost(db(), communityMe(principal), {
        ...body,
        id: params.id,
      });
      if (outcome !== 'saved') {
        throw outcome === 'changed' ? changedMeanwhile('this post', ['text']) : noSuchPost();
      }
      return undefined;
    },
  });

  api.route({
    method: 'delete',
    path: ONE,
    access,
    params: CommunityParams,
    ...none,
    errors: [NOT_FOUND],
    handler: async ({ principal, params }) => {
      if (!(await deleteCommunityPost(db(), communityMe(principal), params.id))) {
        throw noSuchPost();
      }
      return undefined;
    },
  });
}

function registerReport(api: Api, db: UseDb): void {
  /** Tells whoever runs the space about a post or a reply of somebody else. */
  api.route({
    method: 'post',
    path: `${ONE}/report`,
    access,
    params: CommunityParams,
    ...none,
    errors: [NOT_FOUND, TOO_MANY],
    handler: async ({ principal, params }) => {
      const outcome = await reportCommunityPost(db(), communityMe(principal), params.id);
      if (outcome !== 'reported') {
        throw outcome === 'limit' ? tooManyPosts() : noSuchPost();
      }
      return undefined;
    },
  });
}

/** Posts that the people of a company write for each other. No assistant has a tool for any of it. */
export function registerCommunityRoutes(api: Api, db: UseDb): void {
  registerList(api, db);
  registerPost(api, db);
  registerWriting(api, db);
  registerOwn(api, db);
  registerReport(api, db);
  registerCommunityAdmin(api, db);
}
