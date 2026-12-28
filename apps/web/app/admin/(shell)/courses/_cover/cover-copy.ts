import type { MadePictureProblem } from '@open-lms/contracts';
import { COPY as BRAND_COPY } from '../../brand/_screen/copy';

/** Why no picture was made. Never what the provider wrote. */
export const MAKING_PROBLEMS: Readonly<Record<MadePictureProblem, string>> = {
  not_set_up: 'Your company has no OpenAI key here. An admin can add one under AI provider.',
  day_limit: 'Your company made all the pictures it can in a day. Try again tomorrow.',
  key_refused: 'OpenAI refused your company’s key. An admin can check it under AI provider.',
  no_model_access:
    'Your company’s OpenAI key can’t make pictures. An admin can check it at OpenAI.',
  limit_reached: 'Your company’s OpenAI account is at its limit or has no credit left.',
  not_accepted:
    'OpenAI made no picture of this course. Change its name or description, save, and try again.',
  unreachable: 'OpenAI did not answer in time. Try again.',
  no_room: 'There is no storage left for this picture.',
  replaced: 'Another picture was chosen meanwhile, so that one stays.',
  failed: 'The picture could not be made. Try again.',
};

export const COVER_COPY = {
  title: 'Cover picture',
  now: (shows: string): string => `Cover picture: ${shows}`,
  change: 'Change',
  /** Read out for the button, which starts with the word that is seen on it. */
  changeLabel: 'Change cover picture',
  pictures: 'Pictures to choose from',
  upload: 'Upload',
  uploadLabel: 'Upload your own picture',
  make: 'Make a picture',
  makeNote: 'Make a picture uses your company’s OpenAI key.',
  making: 'Making it',
  makingNote: 'This can take two minutes.',
  made: 'The new picture is there.',
  busy: 'A picture is already being made. Wait a few minutes before trying again.',
  noPreview:
    'No preview is available here. Check the original tab before requesting another picture.',
  missingOrder:
    'We lost the connection before the preview was confirmed. Your saved picture is unchanged.',
  preview: 'Preview only. Choose Save changes to use this picture.',
  own: 'Your own picture',
  chosen: 'Your own picture is chosen.',
  default: (shows: string): string => `${shows} (default)`,
  unreadable: 'This file could not be read as a picture. Choose a PNG, JPEG, WebP or SVG file.',
  tooLarge: BRAND_COPY.tooLarge,
} as const;
