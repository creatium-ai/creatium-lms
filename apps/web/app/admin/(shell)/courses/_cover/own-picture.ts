import type { PictureBody } from '@open-lms/contracts';

/** A picture uploaded here and not sent yet, as an address the page can draw. */
export const addressOf = (picture: PictureBody | null): string | null =>
  picture && `data:${picture.contentType};base64,${picture.data}`;
