import { BADGE_PICTURE_TYPES, BadgePictureBody } from '@open-lms/contracts';
import { shrink } from '../../../brand/_screen/shrink';
import { whyNot } from '../../../brand/_screen/why-not';
import { PICTURE } from '../_copy';

export const PICTURE_TYPES: readonly string[] = BADGE_PICTURE_TYPES;

/** A chosen file as the small picture to send, or why it cannot be one. */
export async function badgePictureOf(
  file: File,
): Promise<{ body: BadgePictureBody } | { problem: string }> {
  if (!PICTURE_TYPES.includes(file.type)) {
    return { problem: PICTURE.otherType };
  }
  const body = BadgePictureBody.safeParse(await shrink(file, 'badge'));
  return body.success ? { body: body.data } : { problem: PICTURE[await whyNot(file)] };
}
