import { useState } from 'react';
import type { SaveResult } from '../_actions/change';
import type { FormValues } from './course-form';
import { fileIn, MOST_UNANSWERED, type SeenForm } from './seen-form';
import { withTheirs, type TheirChanges } from './their-changes';
import { pictureClash, type OwnUpload } from './their-picture';

export const isUncertain = ({ kind }: SaveResult): boolean =>
  kind === 'unreachable' || kind === 'failed';

/**
 * The course the form changes, as it opened, however often the page is drawn since. When someone
 * else saved the same field first, the form takes the course as it is now around what was typed,
 * and the person decides by saving again.
 */
export function useSeenForm(opened: SeenForm) {
  const [seen, setSeen] = useState(opened);
  const [unanswered, setUnanswered] = useState<FormValues[]>([]);
  const [theirs, setTheirs] = useState<TheirChanges | null>(null);

  const know = (now: SeenForm, changed: TheirChanges | null): void => {
    setSeen(now);
    setUnanswered([]);
    setTheirs(changed);
  };

  /** Takes in what a save of `typed` came to. Answers what the form has to show then, if not that. */
  const hear = (typed: FormValues, result: SaveResult, own: OwnUpload): FormValues | null => {
    if (result.kind === 'changed_meanwhile' && result.now) {
      const kept = withTheirs(seen, typed, result.now, unanswered);
      const { category } = seen.initial;
      const picture = pictureClash(seen.course, typed, result.now.course, own);
      know(
        { ...result.now, initial: { ...result.now.initial, category } },
        {
          ...kept,
          clashes: [...kept.clashes, ...picture],
          mayBeMine: own.isPictureLost && picture.length > 0,
        },
      );
      return kept.values;
    }
    setTheirs(null);
    if (result.kind === 'saved' || result.kind === 'no_picture') {
      // What a later save finds newer than this is someone else's.
      const { updatedAt = seen.course.updatedAt } = result;
      const course = { ...seen.course, updatedAt };
      know({ ...seen, course, initial: typed, file: fileIn(typed, seen.file) }, null);
    } else if (isUncertain(result)) {
      setUnanswered((before) => [...before, typed].slice(-MOST_UNANSWERED));
    }
    return null;
  };

  const { updatedAt } = seen.course;
  const videoId = seen.file?.videoId ?? null;
  return { seen, theirs, asked: { values: seen.initial, videoId, updatedAt, unanswered }, hear };
}
