import 'server-only';
import { fetchLibrary, type LibraryItem } from '../../../../_api/library';
import type { LinkShown } from '../../../../_api/link-activity';
import { loadPage, type PageLoad } from '../../../_list/load-page';
import { libraryApiQuery, type LibraryState } from './library-state';

export type ShownLibraryKind = LibraryItem['content']['kind'];

/** What a card of the library shows. Nothing else about an item is sent to the browser. */
export interface LibraryCard {
  id: string;
  title: string;
  description: string | null;
  kind: ShownLibraryKind;
  /** What is written in it, for a page: the card opens it to go on writing. */
  pageId?: string;
  /** What a link is, when it is more than a page. */
  activity?: LinkShown['activity'];
  thumbnailUrl: string | null;
  /** How many courses have it now. */
  usedInCourses: number;
  /** The course an uploaded video is the whole of: the card opens it. */
  courseId?: string;
  /** The picture chosen for that course. */
  coverPhoto?: string | null;
  coverVersion?: string | null;
}

export type LibraryView = PageLoad<LibraryState, LibraryCard> & {
  /** How many items fit the search and the type, over all pages. */
  total: number;
};

const courseOf = ({ courseId, coverPhoto, coverVersion }: LibraryItem) =>
  courseId ? { courseId, coverPhoto, coverVersion } : {};

export const toLibraryCard = (item: LibraryItem): LibraryCard => ({
  id: item.id,
  title: item.title,
  description: item.description?.trim() || null,
  kind: item.content.kind,
  ...(item.content.kind === 'link' && item.content.activity
    ? { activity: item.content.activity }
    : {}),
  ...(item.content.kind === 'page' ? { pageId: item.content.pageId } : {}),
  thumbnailUrl: item.thumbnailUrl,
  usedInCourses: item.usedInCourses,
  ...courseOf(item),
});

/** The items for the state in the address, or the reason there are none. */
export async function loadLibrary(state: LibraryState): Promise<LibraryView> {
  let total = 0;
  const view = await loadPage(state, async (asked) => {
    const answer = await fetchLibrary(libraryApiQuery(asked));
    if (!answer.ok) {
      return answer;
    }
    total = answer.data.total;
    const { items, nextCursor } = answer.data;
    return { ok: true, data: { items: items.map(toLibraryCard), nextCursor } };
  });
  return { ...view, total };
}
