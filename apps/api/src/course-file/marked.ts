import { type Opening } from '@open-lms/db';
import { shownOpening } from '../routes/lesson-opening.js';

interface Marked {
  title: string;
  optional?: boolean;
  hidden?: boolean;
  textAbove?: string | null;
  textBelow?: string | null;
}

/** What an author set on a lesson or a module. What was never set is left out. */
export const marked = ({
  title,
  optional,
  hidden,
  textAbove,
  textBelow,
  ...opening
}: Marked & Partial<Opening>) => ({
  title,
  ...(optional && { optional }),
  ...(hidden && { hidden }),
  ...shownOpening(opening),
  ...(textAbove && { textAbove }),
  ...(textBelow && { textBelow }),
});
