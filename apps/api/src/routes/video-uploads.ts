import { type ZodType } from 'zod';
import {
  CancelledVideoUpload,
  CompletedVideoUpload,
  CompleteVideoUploadQuery,
  CourseParams,
  CreateVideoUploadBody,
  type ErrorCode,
  ItemParams,
  ModuleParams,
  VideoPartParams,
  VideoPartReceived,
  VideoUpload,
  VideoUploadList,
  VideoUploadParams,
} from '@open-lms/contracts';
import { type Database, type UploadLimits } from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { type Log } from '../http/request-context.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { assertPlace, type Place } from './package-place.js';
import { seesPeople } from './people-rules.js';
import { type MediaStore } from '../storage/media-store.js';
import { completeUpload } from '../videos/complete.js';
import {
  cancelUpload,
  listUploads,
  readUpload,
  receivePart,
  startUpload,
  type UploadContext,
} from '../videos/upload.js';

const ACCESS = 'courses.manage';
const FILE_ERRORS = ['not_found', 'company_storage_limit', 'storage_unavailable'] as const;
const COMPLETE_ERRORS = [
  ...FILE_ERRORS,
  'conflict',
  'item_changed',
  'module_full',
  'course_full',
  'video_unreadable',
] as const;
const ONE = '/video-uploads/:uploadId';

export interface VideoOptions {
  db: () => Database;
  /** Throws `storage_unavailable` when this install has no storage set up. */
  store: () => MediaStore;
  limits: UploadLimits;
}

type Caller = { principal: Principal; requestId: string; log: Log };

const contextOf = (
  { db, store }: VideoOptions,
  { principal, requestId, log }: Caller,
): UploadContext => ({
  store: store(),
  db: db(),
  actor: actorOf(principal, requestId),
  sees: seesPeople(principal),
  log,
});

// The database writes ids in lower case, and here they are compared as text.
const lower = (id: string): string => id.toLowerCase();

interface PlaceRoute<P> {
  path: string;
  params: ZodType<P>;
  placeOf: (params: P) => Required<Pick<Place, 'courseId' | 'target'>>;
  errors: ErrorCode[];
}

/** One of the two ways into a course made of modules. Parts and the rest are as for a course. */
function registerForPlace<P>(
  api: Api,
  options: VideoOptions,
  { path, params, placeOf, errors }: PlaceRoute<P>,
): void {
  api.route({
    method: 'post',
    path: `${path}/video-uploads`,
    access: ACCESS,
    params,
    body: CreateVideoUploadBody,
    response: VideoUpload,
    status: 201,
    errors: [...FILE_ERRORS, 'conflict', 'payload_too_large', ...errors],
    handler: async (input) => {
      const context = contextOf(options, input);
      const place = placeOf(input.params);
      await assertPlace(context.db, context.actor.organisationId, place);
      return startUpload(context, { ...input.body, ...place }, options.limits);
    },
  });
}

function registerForCourse(api: Api, options: VideoOptions): void {
  api.route({
    method: 'post',
    path: '/courses/:courseId/video-uploads',
    access: ACCESS,
    params: CourseParams,
    body: CreateVideoUploadBody,
    response: VideoUpload,
    status: 201,
    errors: [...FILE_ERRORS, 'conflict', 'payload_too_large'],
    handler: (input) =>
      startUpload(
        contextOf(options, input),
        { ...input.body, courseId: input.params.courseId },
        options.limits,
      ),
  });

  api.route({
    method: 'get',
    path: '/courses/:courseId/video-uploads',
    access: ACCESS,
    params: CourseParams,
    response: VideoUploadList,
    errors: ['not_found', 'storage_unavailable'],
    handler: (input) => listUploads(contextOf(options, input), input.params.courseId),
  });
}

function registerForUpload(api: Api, options: VideoOptions): void {
  api.route({
    method: 'get',
    path: ONE,
    access: ACCESS,
    params: VideoUploadParams,
    response: VideoUpload,
    errors: ['not_found', 'storage_unavailable'],
    handler: (input) => readUpload(contextOf(options, input), input.params.uploadId),
  });

  /** One part, as the raw body. It goes to storage as it arrives and is never held whole. */
  api.route({
    method: 'put',
    path: `${ONE}/parts/:partNumber`,
    access: ACCESS,
    params: VideoPartParams,
    response: VideoPartReceived,
    rawBody: 'application/octet-stream',
    errors: [...FILE_ERRORS, 'unsupported_video'],
    handler: (input) => receivePart(contextOf(options, input), input.params, input.raw),
  });

  api.route({
    method: 'post',
    path: `${ONE}/complete`,
    access: ACCESS,
    params: VideoUploadParams,
    query: CompleteVideoUploadQuery,
    response: CompletedVideoUpload,
    errors: COMPLETE_ERRORS,
    handler: (input) => completeUpload(contextOf(options, input), input.params, input.query),
  });

  api.route({
    method: 'delete',
    path: ONE,
    access: ACCESS,
    params: VideoUploadParams,
    response: CancelledVideoUpload,
    errors: ['not_found', 'conflict', 'storage_unavailable'],
    handler: (input) => cancelUpload(contextOf(options, input), input.params.uploadId),
  });
}

export function registerVideoUploadRoutes(api: Api, options: VideoOptions): void {
  registerForCourse(api, options);
  /** A new item at the end of the module, once the upload is complete. */
  registerForPlace(api, options, {
    path: '/courses/:courseId/modules/:moduleId',
    params: ModuleParams,
    errors: ['module_full', 'course_full'],
    placeOf: ({ courseId, moduleId }) => ({
      courseId: lower(courseId),
      target: { moduleId: lower(moduleId) },
    }),
  });
  /** In place of what the item plays now. */
  registerForPlace(api, options, {
    path: '/courses/:courseId/items/:itemId',
    params: ItemParams,
    errors: [],
    placeOf: ({ courseId, itemId }) => ({
      courseId: lower(courseId),
      target: { itemId: lower(itemId) },
    }),
  });
  registerForUpload(api, options);
}
