import type { FormValues } from './course-form';
import { MEANWHILE_COPY as C } from './form-copy';
import type { Clash } from './keep-parts';
import type { SavedCourse } from './useSavedCover';

type Covered = Pick<SavedCourse, 'coverVersion'>;

/** A picture that was chosen here. */
export interface OwnUpload {
  /** It is sent with the next save, or was not taken by the last one. */
  hasUpload: boolean;
  /** One was sent and got no answer, so it may be stored. */
  isPictureLost: boolean;
}

/**
 * Another picture was uploaded, and what was chosen here would delete it. After an upload of its
 * own that got no answer, the form cannot tell whose it is.
 */
export const pictureClash = (
  seen: Covered,
  { coverPhoto }: FormValues,
  now: Covered,
  { hasUpload, isPictureLost }: OwnUpload,
): readonly Clash[] =>
  (coverPhoto !== '' || hasUpload) && now.coverVersion && now.coverVersion !== seen.coverVersion
    ? [{ label: C.picture, theirs: isPictureLost ? C.uploadedSince : C.uploaded }]
    : [];
