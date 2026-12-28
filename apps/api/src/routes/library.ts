import {
  AddLibraryItemBody,
  type LibraryContentInput,
  LibraryItem,
  LibraryItemParams,
  LIBRARY_KINDS_FOR_COURSES,
  LibraryList,
  LibraryListQuery,
  UpdateLibraryItemBody,
} from '@open-lms/contracts';
import {
  addLibraryItem,
  type Database,
  findLibraryItem,
  haveAllPages,
  type LibraryContentValues,
  listLibraryItems,
  listLibraryWithUploads,
  setLibraryItemArchived,
  updateLibraryItem,
} from '@open-lms/db';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { type LtiContext } from '../lti/context.js';
import { actorOf } from '../people/answer.js';
import { noSuchTool, requireOpenTool } from './course-content.js';
import { EnrolmentListKey, toContentValues } from './course-shapes.js';
import { found, toLibraryItem, toUploadedItem } from './library-shapes.js';
import { toPageValues } from './page-values.js';
import { linkShown } from './link-shown.js';

const ACCESS = 'courses.manage';
const LIBRARY = '/library-items';
const ONE = `${LIBRARY}/:libraryItemId`;

export function toValues(content: LibraryContentInput): LibraryContentValues {
  if (content.kind === 'page') {
    return toPageValues(content);
  }
  const { kind, url: contentUrl } = content;
  if (kind === 'coach' || kind === 'roleplay') {
    return { kind, contentUrl, completionRule: 'on_result', launchTargetId: content.targetId };
  }
  // A tool without an address takes that of the tool.
  return {
    ...toContentValues(content),
    ...linkShown(content),
    kind,
    contentUrl: contentUrl ?? '',
  };
}

const noSuchPage = (): ApiError => new ApiError('not_found', 'There is no such page');

/** A page of another organisation is answered like one that is not there. */
async function requirePage(
  db: Database,
  organisationId: string,
  content: LibraryContentInput | undefined,
): Promise<void> {
  if (content?.kind === 'page' && !(await haveAllPages(db, organisationId, [content.pageId]))) {
    throw noSuchPage();
  }
}

function withItsTool<Item>(item: Item | 'no_such_tool'): Item {
  if (item === 'no_such_tool') {
    throw noSuchTool();
  }
  return item;
}

/** The page can go after `requirePage` found it: the sweep takes old ones that nothing names. */
function withItsPage<Item>(item: Item | 'no_such_page'): Item {
  if (item === 'no_such_page') {
    throw noSuchPage();
  }
  return item;
}

/** An uploaded video cannot be put away, nor go into another course. */
const holdsUploads = ({ kind, forCourse, archived }: LibraryListQuery): boolean =>
  !forCourse && !archived && (kind === undefined || kind === 'video');

function registerList(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: LIBRARY,
    access: ACCESS,
    query: LibraryListQuery,
    response: LibraryList,
    handler: async ({ principal, query }) => {
      const { cursor, kind, forCourse, ...filter } = query;
      const list = holdsUploads(query) ? listLibraryWithUploads : listLibraryItems;
      const page = await list(db(), {
        ...filter,
        shownAs: kind,
        kinds: forCourse ? LIBRARY_KINDS_FOR_COURSES : undefined,
        organisationId: principal.organisationId,
        after: decodeCursor(EnrolmentListKey, cursor),
      });
      return {
        items: page.items.map((entry) =>
          'video' in entry ? toUploadedItem(entry) : toLibraryItem(entry),
        ),
        nextCursor: encodeCursor(page.next),
        total: page.total,
      };
    },
  });
}

function registerRead(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: ONE,
    access: ACCESS,
    params: LibraryItemParams,
    response: LibraryItem,
    errors: ['not_found'],
    handler: async ({ principal, params }) =>
      found(await findLibraryItem(db(), principal.organisationId, params.libraryItemId)),
  });
}

function registerAdd(api: Api, db: () => Database, lti: () => LtiContext): void {
  api.route({
    method: 'post',
    path: LIBRARY,
    access: ACCESS,
    body: AddLibraryItemBody,
    response: LibraryItem,
    status: 201,
    errors: ['not_found', 'lti_unavailable'],
    handler: async ({ principal, body, requestId }) => {
      const { content, description, ...rest } = body;
      await requirePage(db(), principal.organisationId, content);
      await requireOpenTool(db, principal, content, lti);
      const item = await addLibraryItem(db(), actorOf(principal, requestId), {
        ...rest,
        description: description || null,
        content: toValues(content),
      });
      return toLibraryItem(withItsTool(withItsPage(item)));
    },
  });
}

/** What was sent, as it is stored: an empty description is none. */
function change(
  db: Database,
  actor: Parameters<typeof updateLibraryItem>[1],
  id: string,
  { seenUpdatedAt, content, description, ...rest }: UpdateLibraryItemBody,
) {
  const changes = {
    ...rest,
    ...(description === undefined ? {} : { description: description || null }),
    ...(content === undefined ? {} : { content: toValues(content) }),
  };
  const seen = seenUpdatedAt === undefined ? undefined : new Date(seenUpdatedAt);
  return updateLibraryItem(db, actor, id, changes, seen);
}

function registerChange(api: Api, db: () => Database, lti: () => LtiContext): void {
  /** Changes the library alone. Courses that have the item keep the copy they took. */
  api.route({
    method: 'patch',
    path: ONE,
    access: ACCESS,
    params: LibraryItemParams,
    body: UpdateLibraryItemBody,
    response: LibraryItem,
    errors: ['not_found', 'conflict', 'lti_unavailable'],
    handler: async ({ principal, params, body, requestId }) => {
      await requirePage(db(), principal.organisationId, body.content);
      await requireOpenTool(db, principal, body.content, lti);
      const actor = actorOf(principal, requestId);
      const item = await change(db(), actor, params.libraryItemId, body);
      if (item === 'changed_elsewhere') {
        throw new ApiError('conflict', 'This item was changed since it was read');
      }
      return found(withItsTool(withItsPage(item)));
    },
  });
}

function registerArchive(api: Api, db: () => Database): void {
  for (const [action, archived] of [
    ['archive', true],
    ['restore', false],
  ] as const) {
    /** An archived item is no longer offered; courses that have it are not changed. */
    api.route({
      method: 'post',
      path: `${ONE}/${action}`,
      access: ACCESS,
      params: LibraryItemParams,
      response: LibraryItem,
      errors: ['not_found', 'conflict'],
      handler: async ({ principal, params, requestId }) => {
        const actor = actorOf(principal, requestId);
        const item = await setLibraryItemArchived(db(), actor, params.libraryItemId, archived);
        if (item === 'no_such_tool') {
          throw new ApiError('conflict', 'The tool this item opens was removed');
        }
        return found(item);
      },
    });
  }
}

/** What authors can add to any course: links, videos, pages, coaches, roleplays and outside tools. */
export function registerLibraryRoutes(api: Api, db: () => Database, lti: () => LtiContext): void {
  registerList(api, db);
  registerRead(api, db);
  registerAdd(api, db, lti);
  registerChange(api, db, lti);
  registerArchive(api, db);
}
