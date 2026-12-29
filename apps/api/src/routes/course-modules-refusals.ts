import { type ItemAt } from '@open-lms/db';
import { ApiError } from '../errors.js';

export const notOffered = ({ module, item }: ItemAt): ApiError =>
  new ApiError(
    'library_item_unavailable',
    'An item is no longer offered in the library, so nothing was saved',
    [
      {
        path: `modules.${module}.items.${item}.libraryItemId`,
        message: 'Take this item out, or choose another one',
      },
    ],
  );

export const noFile = ({ module, item }: ItemAt): ApiError =>
  new ApiError('validation_failed', 'Some of the input is not valid', [
    {
      path: `body.modules.${module}.items.${item}.content.url`,
      message: 'This item has no uploaded video to keep. Give an address, or upload the video.',
    },
  ]);
