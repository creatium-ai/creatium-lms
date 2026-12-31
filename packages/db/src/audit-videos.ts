import { id, oneOf } from './audit-roles.js';

export const VIDEO_REFUSALS = [
  'not_a_video',
  'codec',
  'duration',
  'too_long',
  'unreadable',
  // Not about the file: the course, module or item it was for is gone.
  'no_place',
  // Nor this: the item it was for was given other content meanwhile.
  'item_changed',
] as const;
export type VideoRefusal = (typeof VIDEO_REFUSALS)[number];
const VIDEO_TYPES = ['video/mp4', 'video/webm'] as const;

type VideoRefused = { reason: VideoRefusal };
/** The code of the language only, never what is said. */
type CaptionsDetails = { language: string };
/** `itemId`: the item of the course that plays it. Left out when the course itself does. */
type VideoDetached = { videoId: string; itemId?: string };
type VideoAttached = VideoDetached & {
  /** Left out when there was no file before. */
  replacedVideoId?: string;
  contentType: (typeof VIDEO_TYPES)[number];
};

export interface VideoDetails {
  'video_upload.started': Record<string, never>;
  'video_upload.cancelled': Record<string, never>;
  'video_upload.refused': VideoRefused;
  'video_captions.added': CaptionsDetails;
  'video_captions.replaced': CaptionsDetails;
  'video_captions.removed': CaptionsDetails;
  'course.video_attached': VideoAttached;
  'course.video_detached': VideoDetached;
}

const refused = (given: VideoRefused): VideoRefused => ({
  reason: oneOf(VIDEO_REFUSALS, given.reason, 'a reason'),
});

const LANGUAGE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/;

function captions({ language }: CaptionsDetails): CaptionsDetails {
  if (!LANGUAGE.test(language)) {
    throw new Error('audit: a language is recorded by its code only');
  }
  return { language };
}

const detached = (given: VideoDetached): VideoDetached => ({
  videoId: id(given.videoId),
  ...(given.itemId !== undefined && { itemId: id(given.itemId) }),
});

const attached = (given: VideoAttached): VideoAttached => ({
  ...detached(given),
  ...(given.replacedVideoId !== undefined && { replacedVideoId: id(given.replacedVideoId) }),
  contentType: oneOf(VIDEO_TYPES, given.contentType, 'a video type'),
});

/** What each record about a video keeps, rebuilt from the fields named above. */
export const VIDEO_DETAILS: {
  [A in keyof VideoDetails]: (given: VideoDetails[A]) => VideoDetails[A];
} = {
  'video_upload.started': () => ({}),
  'video_upload.cancelled': () => ({}),
  'video_upload.refused': refused,
  'video_captions.added': captions,
  'video_captions.replaced': captions,
  'video_captions.removed': captions,
  'course.video_attached': attached,
  'course.video_detached': detached,
};

/** What each record about a video is about. */
export const VIDEO_TARGETS: Record<keyof VideoDetails, 'video' | 'course'> = {
  'video_upload.started': 'video',
  'video_upload.cancelled': 'video',
  'video_upload.refused': 'video',
  'video_captions.added': 'video',
  'video_captions.replaced': 'video',
  'video_captions.removed': 'video',
  'course.video_attached': 'course',
  'course.video_detached': 'course',
};
