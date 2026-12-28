import { type ItemContentInput, type SavedItem, type SavedModule } from '@open-lms/contracts';
import {
  type ItemContentValues,
  type NotOffered,
  type ReadModules,
  type SaveModulesResult,
  type SaveRefusal,
  type SentCopy,
  type SentItem,
  type SentModule,
} from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { logFinished } from '../learning/log-events.js';
import { type LtiContext } from '../lti/context.js';
import { toolsAreOff } from '../lti/opens-at.js';
import { noSuchCourse, notOpenable, toContentValues } from './course-shapes.js';
import { linkShown } from './link-shown.js';
import { toPageValues } from './page-values.js';
import { openedOverHttp, openedWhileOff, toolGone } from './tool-lesson-refusals.js';

const conflict = (message: string) => () => new ApiError('conflict', message);

const REFUSALS: Record<SaveRefusal, () => ApiError> = {
  not_found: noSuchCourse,
  modules_changed: () =>
    new ApiError('modules_changed', 'Someone else changed this course, so nothing was saved'),
  started: conflict('People have started this course, so it cannot be divided into modules'),
  not_an_item: conflict('What this course plays cannot be part of a course with modules yet'),
  unknown: () => new ApiError('not_found', 'A module or an item is not in this course'),
  kind_in_use: conflict('People have started this item, so its kind cannot change'),
  no_such_page: () => new ApiError('not_found', 'There is no such page'),
  not_launchable: conflict('A published course needs an item, and every video needs its length'),
};

const notOffered = ({ module, item }: NotOffered): ApiError =>
  new ApiError(
    'library_item_unavailable',
    'An item is no longer offered in the library, so nothing was saved',
    [
      {
        path: `modules.${module}.items.${item}.libraryItemId`,
        message: 'Take this item out, or choose another one',
      },
    ],
  );

// The database writes ids in lower case, and here they are compared as text.
const known = (id: string | undefined) => (id === undefined ? {} : { id: id.toLowerCase() });

function toItemContent(content: ItemContentInput): ItemContentValues {
  if (content.kind === 'page') {
    return toPageValues(content);
  }
  const { kind, url } = content;
  // A tool without an address takes that of the tool.
  return { ...toContentValues(content), ...linkShown(content), kind, contentUrl: url ?? '' };
}

const toSentItem = ({ id, title = '', description, content }: SavedItem): SentItem => ({
  ...known(id),
  title,
  description: description || null,
  ...(content ? { content: toItemContent(content) } : {}),
});

const toSentCopy = (libraryItemId: string, { title, description }: SavedItem): SentCopy => ({
  libraryItemId: libraryItemId.toLowerCase(),
  ...(title === undefined ? {} : { title }),
  ...(description === undefined ? {} : { description: description || null }),
});

export const toSentModule = ({ id, title, items }: SavedModule): SentModule => ({
  ...known(id),
  title,
  items: items.map((item) =>
    item.libraryItemId ? toSentCopy(item.libraryItemId, item) : toSentItem(item),
  ),
});

function refusalOf(
  result: Exclude<SaveModulesResult, { status: 'saved' }>,
  sent: readonly SavedModule[],
  lti: () => LtiContext,
): ApiError {
  switch (result.status) {
    case 'not_openable':
      return notOpenable(result.item);
    case 'not_offered':
      return notOffered(result.at);
    case 'no_such_tool':
      return toolGone(result.at);
    case 'tool_not_openable':
      return (toolsAreOff(lti) ? openedWhileOff : openedOverHttp)(sent, result.at);
    default:
      return REFUSALS[result.status]();
  }
}

interface Saving {
  principal: Principal;
  log: Log;
  lti: () => LtiContext;
}

/** The modules as they are after a save, with a line in the log. A refusal is thrown. */
export function savedModules(
  result: SaveModulesResult,
  sent: readonly SavedModule[],
  { principal, log, lti }: Saving,
): ReadModules {
  if (result.status !== 'saved') {
    throw refusalOf(result, sent, lti);
  }
  if (result.counts) {
    const { courseId, revision } = result.course;
    log({ level: 'info', msg: 'course modules changed', courseId, revision, ...result.counts });
    logFinished(log, principal.organisationId, courseId, result.finished);
  }
  return result.course;
}
