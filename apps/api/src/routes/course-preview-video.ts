import { z } from 'zod';
import {
  CaptionLanguage,
  Captions,
  ItemParams,
  permissionsOf,
  type Playback,
  VideoType,
} from '@open-lms/contracts';
import {
  type MediaFile,
  type PreviewVideo,
  previewCaptions,
  previewVideo,
  type ReadOnly,
  rolesNow,
  type VideoToPreview,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { type MediaStore } from '../storage/media-store.js';
import { sendMedia } from '../videos/send-media.js';

const ACCESS = 'courses.manage';
const PATH = '/courses/:courseId/preview/items/:itemId';
/** For the player alone, which asks again after it. The file itself asks for the sign-in each time. */
const ASK_AGAIN_SECONDS = 4 * 60 * 60;

const CaptionsAt = ItemParams.extend({ language: CaptionLanguage });
const FileAnswer = z.object({
  organisationId: z.string(),
  userId: z.string(),
  storageKey: z.string(),
  byteSize: z.number(),
  contentType: VideoType,
});
type FileAnswer = z.infer<typeof FileAnswer>;

interface Asked extends VideoToPreview {
  userId: string;
}

const noVideo = () => new ApiError('not_found', 'There is no video to play');

/** Where the player of the preview loads an uploaded file. No secret is in it. */
export function previewPlayback(
  { courseId, itemId }: Pick<Asked, 'courseId' | 'itemId'>,
  { file, captions }: PreviewVideo,
): Playback {
  return {
    url: `/courses/${courseId}/preview/items/${itemId}/video`,
    expiresAt: new Date(Date.now() + ASK_AGAIN_SECONDS * 1000).toISOString(),
    expiresInSeconds: ASK_AGAIN_SECONDS,
    videoId: file.id,
    contentType: file.contentType as Playback['contentType'],
    ...(captions.length > 0 && { captions: captions as Playback['captions'] }),
  };
}

async function fileFor(
  read: ReadOnly,
  { userId, ...asked }: Asked,
): Promise<MediaFile & FileAnswer> {
  const video = await read((tx) => previewVideo(tx, asked));
  if (!video) {
    throw noVideo();
  }
  const { storageKey, byteSize, contentType } = video.file;
  const { organisationId } = asked;
  const type = contentType as FileAnswer['contentType'];
  return { organisationId, userId, storageKey, byteSize, contentType: type };
}

/** The same question the route asked at first: an answer goes on for as long as the video is long. */
async function stillMay(read: ReadOnly, asked: Asked): Promise<void> {
  const roles = await read((tx) => rolesNow(tx, asked));
  if (!permissionsOf(roles).includes(ACCESS)) {
    throw noVideo();
  }
  await fileFor(read, asked);
}

/** The uploaded video of a lesson and its captions, for whoever may change the course. */
export function registerPreviewVideoRoutes(
  api: Api,
  { read, store }: { read: ReadOnly; store: () => MediaStore },
): void {
  api.route({
    method: 'get',
    path: `${PATH}/video`,
    access: ACCESS,
    params: ItemParams,
    response: FileAnswer,
    statuses: [200, 206, 416],
    sends: VideoType.options,
    errors: ['not_found', 'storage_unavailable', 'too_many_requests'],
    handler: ({ principal: { organisationId, id: userId }, params }) => {
      store();
      return fileFor(read, { organisationId, userId, ...params });
    },
    send: (file, req, res) => {
      const { organisationId, userId } = file;
      const asked = { organisationId, userId, ...ItemParams.parse(req.params) };
      return sendMedia({ store: store(), file, check: () => stillMay(read, asked) }, req, res);
    },
  });

  api.route({
    method: 'get',
    path: `${PATH}/captions/:language`,
    access: ACCESS,
    params: CaptionsAt,
    response: Captions,
    errors: ['not_found'],
    handler: async ({ principal: { organisationId }, params }) => {
      const vtt = await read((tx) => previewCaptions(tx, { organisationId, ...params }));
      if (vtt === undefined) {
        throw new ApiError('not_found', 'There are no captions to show');
      }
      return { language: params.language, vtt };
    },
  });
}
