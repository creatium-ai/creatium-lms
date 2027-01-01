import type { JSX } from 'react';
import type { MyItem, MyOutline } from '../../_api/my-outline';
import { LessonNotes } from '../_notes/LessonNotes';
import { canTryAgain } from './CourseParts';

/** A closed course or a locked lesson says why in place of the player: another try cannot help. */
export const canRetry = (outline: MyOutline, item: MyItem): boolean =>
  canTryAgain(outline) && !item.opensAfter;

interface NotesOnProps {
  outline: MyOutline;
  item: MyItem;
}

/** A lesson nobody can open yet, or any more, takes no notes. */
export const NotesOn = ({ outline, item }: NotesOnProps): JSX.Element | null =>
  canRetry(outline, item) ? <LessonNotes courseId={outline.courseId} itemId={item.id} /> : null;
