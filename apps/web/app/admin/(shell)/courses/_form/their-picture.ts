import type { FormValues } from './course-form';
import { MEANWHILE_COPY as C } from './form-copy';
import type { Clash } from './keep-parts';
import type { SavedCourse } from './useSavedCover';

type Covered = Pick<SavedCourse, 'coverVersion'>;

/** Someone else uploaded a picture, and the photo that was chosen here would delete it. */
export const pictureClash = (
  seen: Covered,
  { coverPhoto }: FormValues,
  now: Covered,
): readonly Clash[] =>
  coverPhoto !== '' && now.coverVersion && now.coverVersion !== seen.coverVersion
    ? [{ label: C.picture, theirs: C.uploaded }]
    : [];
