import type { FormValues } from './course-form';
import { MEANWHILE_COPY as C } from './form-copy';
import type { Clash } from './keep-parts';
import type { SavedCourse } from './useSavedCover';

type Covered = Pick<SavedCourse, 'coverVersion'>;

/** A picture that was chosen here. */
export interface OwnUpload {
  /** It is sent with the next save, or was not taken by the last one. */
  hasUpload: boolean;
}

/**
 * A new picture may have been generated, uploaded elsewhere or saved here without an answer.
 */
export const pictureClash = (
  seen: Covered,
  { coverPhoto }: FormValues,
  now: Covered,
  { hasUpload }: OwnUpload,
): readonly Clash[] =>
  (coverPhoto !== '' || hasUpload) && (now.coverVersion ?? null) !== (seen.coverVersion ?? null)
    ? [{ label: C.picture, theirs: C.different }]
    : [];
