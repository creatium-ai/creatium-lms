import { type SavedModule } from '@open-lms/contracts';
import { type NotOffered } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { noSuchTool, notOverHttps, toolsOff } from './course-content.js';

const itemAt = ({ module, item }: NotOffered): string => `modules.${module}.items.${item}`;
const contentAt = (at: NotOffered): string => `${itemAt(at)}.content`;
const copyAt = (at: NotOffered): string => `${itemAt(at)}.libraryItemId`;

export const toolGone = (at: NotOffered): ApiError => noSuchTool(contentAt(at));

/** The lesson that would open a tool while this install opens none. */
export function openedWhileOff(sent: readonly SavedModule[], at: NotOffered): ApiError {
  const { libraryItemId } = sent[at.module].items[at.item];
  return toolsOff(libraryItemId ? copyAt(at) : `${contentAt(at)}.toolId`);
}

/** The lesson that would open its tool over http, by what it has that address from. */
export function openedOverHttp(sent: readonly SavedModule[], at: NotOffered): ApiError {
  const item = sent[at.module].items[at.item];
  if (!item.libraryItemId) {
    return notOverHttps(
      item.content?.kind === 'lti' && item.content.url !== undefined,
      contentAt(at),
    );
  }
  return new ApiError('validation_failed', 'An LTI tool opens over https', [
    {
      path: copyAt(at),
      message: 'This item has an http address; change it in the library first',
    },
  ]);
}
