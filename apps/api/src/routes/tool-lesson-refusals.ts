import { type SavedModule } from '@open-lms/contracts';
import { type ItemAt } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { noSuchTool, notOverHttps } from './course-content.js';

const contentAt = ({ module, item }: ItemAt): string => `modules.${module}.items.${item}.content`;

export const toolGone = (at: ItemAt): ApiError => noSuchTool(contentAt(at));

/** The lesson that would open its tool over http, by what it has that address from. */
export function openedOverHttp(sent: readonly SavedModule[], at: ItemAt): ApiError {
  const item = sent[at.module].items[at.item];
  if (!item.libraryItemId) {
    return notOverHttps(
      item.content?.kind === 'lti' && item.content.url !== undefined,
      contentAt(at),
    );
  }
  return new ApiError('validation_failed', 'An LTI tool opens over https', [
    {
      path: `modules.${at.module}.items.${at.item}.libraryItemId`,
      message: 'This item has an http address; change it in the library first',
    },
  ]);
}
