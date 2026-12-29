import type { ShownContent } from '../../../../_api/course-shape';
import { itemAt, type Change } from './changes';
import { isStoredAs, sameContent, type Draft, type DraftItem } from './draft';
import type { Edit } from './edit';

/** The ids that what was new has now, by the key it had here. */
export type Ids = ReadonlyMap<string, string>;

type Changed = Pick<Edit, 'draft' | 'log'>;

const contentAt = (draft: Draft, key: string): ShownContent | undefined =>
  itemAt(draft, key)?.content;

const isSame = (one: ShownContent | undefined, other: ShownContent): boolean =>
  one !== undefined && sameContent(one, other);

const isOtherContent = (change: Change, { key, content }: DraftItem): boolean =>
  change.do === 'change_item' &&
  change.item.key === key &&
  !sameContent(change.item.content, content);

/** Whether it went out without a link like this, and nobody touched the link since. */
function isAsSent({ sent }: Edit, item: DraftItem): boolean {
  const last = sent.findLast(({ draft }) => isSame(contentAt(draft, item.key), item.content));
  return last !== undefined && !last.since.some((change) => isOtherContent(change, item));
}

/** Whether the lesson had this link before the one was taken out. Then that has yet to arrive. */
const isEarlier = ({ base, sent }: Edit, key: string, content: ShownContent): boolean =>
  [base, ...sent.map(({ draft }) => draft)].some((draft) => isSame(contentAt(draft, key), content));

/** The link that a lesson sent without one has now, or null when it keeps what is here. */
function givenTo(edit: Edit, item: DraftItem, stored: ShownContent | undefined) {
  const isGiven =
    stored !== undefined &&
    !sameContent(item.content, stored) &&
    isStoredAs(item.content, stored) &&
    isAsSent(edit, item) &&
    !isEarlier(edit, item.key, stored);
  return isGiven ? stored : null;
}

/**
 * A lesson in a tool can be sent without a link, and the server puts that of the tool in. When its
 * answer was lost, the link that is stored is what the lesson has here too, also when someone else
 * gave it another since. Otherwise it would look changed, and the next save would take theirs away.
 */
export function withGivenLinks(
  edit: Edit,
  { draft, log }: Changed,
  ids: Ids,
  stored: Draft,
): Changed {
  const given = new Map<string, ShownContent>();
  for (const item of draft.flatMap(({ items }) => items)) {
    const link = givenTo(edit, item, contentAt(stored, ids.get(item.key) ?? item.key));
    if (link) {
      given.set(item.key, link);
    }
  }
  const put = (item: DraftItem): DraftItem => {
    const content = given.get(item.key);
    return content && isStoredAs(item.content, content) ? { ...item, content } : item;
  };
  return {
    draft: draft.map((module) => ({ ...module, items: module.items.map(put) })),
    log: log.map((change) =>
      change.do === 'add_item' || change.do === 'change_item'
        ? { ...change, item: put(change.item) }
        : change,
    ),
  };
}
