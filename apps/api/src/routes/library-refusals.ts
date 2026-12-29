import { ApiError } from '../errors.js';
import { noSuchTool } from './course-content.js';
import { noSuchLessonFile } from './file-values.js';

export const noSuchPage = (): ApiError => new ApiError('not_found', 'There is no such page');

type NothingThere = 'no_such_tool' | 'no_such_skill' | 'no_such_page' | 'no_such_file';

/**
 * What an item names is looked for as it is saved: its tool, its skills, its page or its uploaded file. The page
 * can go after the route found it: the sweep takes old ones that nothing names.
 */
export function withItsParts<Item>(item: Item | NothingThere): Item {
  switch (item) {
    case 'no_such_tool':
      throw noSuchTool();
    case 'no_such_skill':
      throw new ApiError('not_found', 'There is no such skill');
    case 'no_such_page':
      throw noSuchPage();
    case 'no_such_file':
      throw noSuchLessonFile('content.fileId');
    default:
      return item as Item;
  }
}
