import {
  AddLibraryItemBody,
  LibraryContent,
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
  haveAllPages,
  type LibraryContentValues,
  type LibraryItemRecord,
  listLibraryItems,
  listLibraryWithUploads,
  setLibraryItemArchived,
  updateLibraryItem,
  type UploadedVideo,
} from '@open-lms/db';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { EnrolmentListKey, iso, isoOrNull, toContent, toContentValues } from './course-shapes.js';
import { toPageValues } from './page-values.js';
import { linkShown } from './link-shown.js';

const ACCESS = 'courses.manage';
const LIBRARY = '/library-items';
const ONE = `${LIBRARY}/:libraryItemId`;

function toValues(content: LibraryContentInput): LibraryContentValues {
  if (content.kind === 'page') {
    return toPageValues(content);
  }
  const { kind, url: contentUrl } = content;
  if (kind === 'coach' || kind === 'roleplay') {
    return { kind, contentUrl, completionRule: 'on_result', launchTargetId: content.targetId };
  }
  return { ...toContentValues(content), ...linkShown(content), kind, contentUrl };
}

/** A page of another organisation is answered like one that is not there. */
async function requirePage(
  db: Database,
  organisationId: string,
  content: LibraryContentInput | undefined,
): Promise<void> {
  if (content?.kind === 'page' && !(await haveAllPages(db, organisationId, [content.pageId]))) {
    throw new ApiError('not_found', 'There is no such page');
  }
}

const toLibraryItem = (item: LibraryItemRecord): LibraryItem => ({
  id: item.id,
  title: item.title,
  description: item.description,
  content: LibraryContent.parse(toContent(item)),
  thumbnailUrl: item.thumbnailUrl,
  usedInCourses: item.usedInCourses,
  archivedAt: isoOrNull(item.archivedAt),
  createdAt: iso(item.createdAt),
  updatedAt: iso(item.updatedAt),
});

/** The library keeps no row for it: its id is that of its course. */
const toUploadedItem = ({ course, video }: UploadedVideo): LibraryItem => ({
  id: course.id,
  courseId: course.id,
  title: course.title,
  description: course.description,
  content: LibraryContent.parse(toContent(course, video)),
  thumbnailUrl: course.thumbnailUrl,
  coverPhoto: course.coverPhoto,
  coverVersion: course.coverVersion,
  usedInCourses: 0,
  archivedAt: null,
  createdAt: iso(course.createdAt),
  updatedAt: iso(course.updatedAt),
});

/** An uploaded video cannot be put away, nor go into another course. */
const holdsUploads = ({ kind, forCourse, archived }: LibraryListQuery): boolean =>
  !forCourse && !archived && (kind === undefined || kind === 'video');

function found(item: LibraryItemRecord | undefined): LibraryItem {
  if (!item) {
    throw new ApiError('not_found', 'There is no such library item');
  }
  return toLibraryItem(item);
}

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

function registerAdd(api: Api, db: () => Database): void {
  api.route({
    method: 'post',
    path: LIBRARY,
    access: ACCESS,
    body: AddLibraryItemBody,
    response: LibraryItem,
    status: 201,
    errors: ['not_found'],
    handler: async ({ principal, body, requestId }) => {
      const { content, description, ...rest } = body;
      await requirePage(db(), principal.organisationId, content);
      const item = await addLibraryItem(db(), actorOf(principal, requestId), {
        ...rest,
        description: description || null,
        content: toValues(content),
      });
      return toLibraryItem(item);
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

function registerChange(api: Api, db: () => Database): void {
  /** Changes the library alone. Courses that have the item keep the copy they took. */
  api.route({
    method: 'patch',
    path: ONE,
    access: ACCESS,
    params: LibraryItemParams,
    body: UpdateLibraryItemBody,
    response: LibraryItem,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, params, body, requestId }) => {
      await requirePage(db(), principal.organisationId, body.content);
      const actor = actorOf(principal, requestId);
      const item = await change(db(), actor, params.libraryItemId, body);
      if (item === 'changed_elsewhere') {
        throw new ApiError('conflict', 'This item was changed since it was read');
      }
      return found(item);
    },
  });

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
      errors: ['not_found'],
      handler: async ({ principal, params, requestId }) => {
        const actor = actorOf(principal, requestId);
        return found(await setLibraryItemArchived(db(), actor, params.libraryItemId, archived));
      },
    });
  }
}

/** What authors can add to any course: links, videos, pages, coaches and roleplays. */
export function registerLibraryRoutes(api: Api, db: () => Database): void {
  registerList(api, db);
  registerAdd(api, db);
  registerChange(api, db);
}
