import { MAX_TITLE_LENGTH } from '@open-lms/contracts';
import { sameText, type CourseName } from '@open-lms/db';

/** Whether the course and the cells after it are a title that was cut where it has a separator. */
export type IsInPieces = (fromCourse: readonly string[]) => boolean;

/**
 * Half a title can be the title of another course, and then nothing else on the line looks wrong.
 * Spaces beside the separator do not count, as a cell does not keep them.
 */
export function piecesFinder(courses: readonly CourseName[], separator: string): IsInPieces {
  const pieces = (title: string): string[] => title.split(separator).map(sameText);
  const titles = new Set(
    courses.flatMap(({ title }) =>
      title.includes(separator) ? [pieces(title).join(separator)] : [],
    ),
  );
  if (titles.size === 0) {
    return () => false;
  }
  return ([first = '', ...rest]) => {
    let joined = pieces(first).join(separator);
    for (const cell of rest) {
      // No title is as long, so a line of a million cells is not read to its end.
      if (joined.length > 2 * MAX_TITLE_LENGTH) {
        return false;
      }
      joined += separator + pieces(cell).join(separator);
      // An empty cell is one that nobody filled in, and not the end of a title.
      if (cell.trim() !== '' && titles.has(joined)) {
        return true;
      }
    }
    return false;
  };
}
