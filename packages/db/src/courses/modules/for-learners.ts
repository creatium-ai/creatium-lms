import { type Transaction } from '../../audit.js';
import { lessonsWithoutTool, type MayOpenAt } from './tools.js';
import { canLaunchItem } from './publishable.js';
import { closedItem, type CourseItemRow, type NamedItem } from './values.js';

export type NotForLearners =
  { status: 'not_openable' | 'tool_removed'; item: NamedItem } | { status: 'not_launchable' };

type Lesson = Pick<
  CourseItemRow,
  'id' | 'organisationId' | 'kind' | 'title' | 'contentUrl' | 'durationSeconds' | 'ltiToolId'
>;

/** The first of these lessons that learners could not do, asked before it goes in a published course. */
export async function notForLearners(
  tx: Transaction,
  items: readonly Lesson[],
  mayOpenAt: MayOpenAt,
): Promise<NotForLearners | undefined> {
  const closed = closedItem([{ items }]);
  if (closed) {
    return { status: 'not_openable', item: closed };
  }
  if (!items.every(canLaunchItem)) {
    return { status: 'not_launchable' };
  }
  const organisationId = items.at(0)?.organisationId;
  const withoutTool =
    organisationId && (await lessonsWithoutTool(tx, organisationId, [{ items }])).at(0);
  if (withoutTool) {
    return { status: 'tool_removed', item: withoutTool };
  }
  const shut = items.find(
    ({ kind, contentUrl }) => kind === 'lti' && (!contentUrl || !mayOpenAt(contentUrl)),
  );
  return shut && { status: 'not_openable', item: { id: shut.id, title: shut.title } };
}
