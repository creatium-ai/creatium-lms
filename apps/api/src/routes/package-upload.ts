import { type ZodType } from 'zod';
import {
  AppendModulePackageQuery,
  CourseParams,
  type ErrorCode,
  ItemParams,
  ModuleParams,
  ReplaceItemPackageQuery,
} from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { type Api, type RouteInput } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { contentOff } from '../scorm/off.js';
import { type Launchable } from '../scorm/package/import.js';
import { type ObjectStore } from '../storage/object-store.js';
import { type PackageRow, type PackageUpload, type Taken, takeIn } from './package-import.js';
import { askPlace, modulesNow, type Place } from './package-place.js';
import { seenOf } from './package-seen.js';

const ERRORS: ErrorCode[] = [
  'not_found',
  'conflict',
  'payload_too_large',
  'company_storage_limit',
  'package_refused',
  'too_many_requests',
  'content_unavailable',
  'storage_unavailable',
];

/** What all three routes of a kind have in common. */
const uploadRoute = { access: 'courses.manage', rawBody: 'application/zip', status: 201 } as const;

/** A course upload sets its course owner before returning the stored package. */
export function uploadedCourseId({ courseId }: { courseId: string | null }): string {
  if (courseId === null) {
    throw new Error('A course upload returned a library package');
  }
  return courseId;
}

type Sent = Pick<
  RouteInput<'courses.manage', unknown, unknown, unknown>,
  'principal' | 'requestId' | 'raw' | 'log'
>;
type Receive<R> = (sent: Sent, place: Place) => Promise<Taken<R>>;

/** Takes one upload in, once there is somewhere for it to go. */
function receiver<L extends Launchable, R extends PackageRow, S>(
  db: () => Database,
  store: ObjectStore | undefined,
  upload: PackageUpload<L, R, S>,
): Receive<R> {
  return async ({ principal, requestId, raw, log }, place) => {
    if (!store) {
      throw contentOff(upload.label);
    }
    const actor = actorOf(principal, requestId);
    const target = { ...(await askPlace(db(), actor, place)), store, actor, log };
    return takeIn(upload, db(), target, raw);
  };
}

// The database writes ids in lower case, and here they are compared as text.
const lower = (id: string): string => id.toLowerCase();

const inModule = (
  { courseId, moduleId }: ModuleParams,
  query: AppendModulePackageQuery,
): Place => ({
  courseId: lower(courseId),
  target: { moduleId: lower(moduleId), wasPublished: query.wasPublished },
  revisionSeen: query.revision,
});
const atItem = ({ courseId, itemId }: ItemParams, seen: ReplaceItemPackageQuery): Place => ({
  courseId: lower(courseId),
  target: { itemId: lower(itemId), wasPublished: seen.wasPublished },
  packageSeen: seenOf(seen),
});
const atCourse = (params: CourseParams, seen: ReplaceItemPackageQuery): Place => ({
  ...params,
  packageSeen: seenOf(seen),
  courseWasPublished: seen.wasPublished,
});

interface ItemRoute<P, Q> {
  method: 'post' | 'put';
  path: string;
  params: ZodType<P>;
  query?: ZodType<Q>;
  placeOf: (params: P, query: Q) => Place;
  errors: ErrorCode[];
}

/** One of the two ways into a course made of modules. */
function registerItemUpload<L extends Launchable, R extends PackageRow, S, P, Q>(
  api: Api,
  db: () => Database,
  { kind, itemShape, toShape }: PackageUpload<L, R, S>,
  receive: Receive<R>,
  { placeOf, path, ...route }: ItemRoute<P, Q>,
): void {
  api.route({
    ...uploadRoute,
    ...route,
    path: `${path}/${kind}-package`,
    response: itemShape,
    handler: async (sent) => {
      const place = placeOf(sent.params, sent.query);
      const { package: row, itemIds } = await receive(sent, place);
      const course = await modulesNow(db(), sent.principal.organisationId, place.courseId);
      // The only item of a course without modules has the course's own id.
      const itemId = row.itemId ?? course.courseId;
      return { itemId, ...(itemIds ? { itemIds } : {}), package: toShape(row), course };
    },
  });
}

/**
 * Uploads a package: the first of a course or an item, one that takes the place of the last, or a
 * new item. People in the middle of an attempt finish it on the package they started with.
 */
export function registerPackageUpload<L extends Launchable, R extends PackageRow, S>(
  api: Api,
  db: () => Database,
  store: ObjectStore | undefined,
  upload: PackageUpload<L, R, S>,
): void {
  const { kind, shape, toShape } = upload;
  const receive = receiver(db, store, upload);
  api.route({
    ...uploadRoute,
    method: 'put',
    path: `/courses/:courseId/${kind}-package`,
    params: CourseParams,
    query: ReplaceItemPackageQuery,
    response: shape,
    errors: ERRORS,
    handler: async (sent) => {
      const place = atCourse(sent.params, sent.query);
      return toShape((await receive(sent, place)).package);
    },
  });
  registerItemUpload(api, db, upload, receive, {
    method: 'post',
    path: '/courses/:courseId/modules/:moduleId',
    params: ModuleParams,
    query: AppendModulePackageQuery,
    errors: [...ERRORS, 'module_full', 'course_full', 'modules_changed'],
    placeOf: inModule,
  });
  registerItemUpload(api, db, upload, receive, {
    method: 'put',
    path: '/courses/:courseId/items/:itemId',
    params: ItemParams,
    query: ReplaceItemPackageQuery,
    errors: ERRORS,
    placeOf: atItem,
  });
}
