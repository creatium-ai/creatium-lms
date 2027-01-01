import {
  Captions,
  CAPTIONS_MEDIA_TYPE,
  CaptionsList,
  CaptionsParams,
  CaptionsSeen,
  CaptionsUpload,
  VideoParams,
} from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { seenOf } from '../http/seen.js';
import { actorOf } from '../people/answer.js';
import { captionsOf, dropCaptions, myCaptions, putCaptions } from '../videos/captions/service.js';

const ACCESS = 'courses.manage';
const ONE = '/videos/:videoId/captions/:language';

function registerChanges(api: Api, db: () => Database): void {
  /** The .vtt or .srt file as the raw body. It replaces what the video has in that language. */
  api.route({
    method: 'put',
    path: ONE,
    access: ACCESS,
    params: CaptionsParams,
    query: CaptionsSeen,
    rawBody: CAPTIONS_MEDIA_TYPE,
    response: CaptionsUpload,
    errors: ['not_found', 'conflict', 'payload_too_large', 'company_storage_limit'],
    handler: async ({ principal, requestId, params, query, raw, log }) => {
      const asked = { ...params, seen: seenOf(query) };
      const list = await putCaptions(db(), actorOf(principal, requestId), asked, raw);
      log({ level: 'info', msg: 'video captions saved', ...params });
      return list;
    },
  });

  api.route({
    method: 'delete',
    path: ONE,
    access: ACCESS,
    params: CaptionsParams,
    query: CaptionsSeen,
    response: CaptionsList,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params, query, log }) => {
      const asked = { ...params, seen: seenOf(query) };
      const list = await dropCaptions(db(), actorOf(principal, requestId), asked);
      log({ level: 'info', msg: 'video captions removed', ...params });
      return list;
    },
  });
}

/** Captions of an uploaded video. They belong to the file, whatever course or lesson plays it. */
export function registerVideoCaptionRoutes(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/videos/:videoId/captions',
    access: ACCESS,
    params: VideoParams,
    response: CaptionsList,
    errors: ['not_found'],
    handler: ({ principal, params }) => captionsOf(db(), principal.organisationId, params.videoId),
  });

  registerChanges(api, db);

  /** The captions of a video I may watch, by the same rule as the video itself. */
  api.route({
    method: 'get',
    path: '/me/videos/:videoId/captions/:language',
    access: 'signed-in',
    params: CaptionsParams,
    response: Captions,
    errors: ['not_found'],
    handler: ({ principal: { organisationId, id: userId, onlyCourse: courseId }, params }) =>
      myCaptions(db(), { organisationId, userId, courseId }, params),
  });
}
