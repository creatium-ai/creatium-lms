import { type Opening } from '@open-lms/db';
import { type Numbered, openingToFile } from './opening.js';

interface Marked {
  title: string;
  optional?: boolean;
  hidden?: boolean;
  textAbove?: string | null;
  textBelow?: string | null;
}

/** What an author set on a lesson or a module. What was never set is left out. */
export const marked = (
  { title, optional, hidden, textAbove, textBelow, ...opening }: Marked & Partial<Opening>,
  numbered: Numbered,
) => ({
  title,
  ...(optional && { optional }),
  ...(hidden && { hidden }),
  ...openingToFile(opening, numbered),
  ...(textAbove && { textAbove }),
  ...(textBelow && { textBelow }),
});
