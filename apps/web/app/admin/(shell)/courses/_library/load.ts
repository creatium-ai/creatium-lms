import 'server-only';
import { fetchLibrary, fetchLibraryItem, type LibraryItem } from '../../../../_api/library';
import { fileShownOf, type FileShown } from '../../../../_api/lesson-file';
import type { LinkShown } from '../../../../_api/link-activity';
import { loadPage, type PageLoad } from '../../../_list/load-page';
import type { FormContent } from './copy';
import {
  ANY_ARCHIVED_QUERY,
  isFiltered,
  isPackageLibraryType,
  libraryApiQuery,
  withFilters,
  type LibraryState,
} from './library-state';
import { packageInfo } from './package-label';

export type ShownLibraryKind = LibraryItem['content']['kind'];

/** What a card of the library shows, and what its form changes. */
export interface LibraryCard {
  id: string;
  title: string;
  description: string | null;
  kind: ShownLibraryKind;
  packageInfo?: string;
  /** What is written in it, for a page: the card opens it to go on writing. */
  pageId?: string;
  /** What the generic form can edit. Packages have their own upload flow. */
  content?: FormContent;
  assessment?: Extract<LibraryItem['content'], { kind: 'lti' }>;
  /** What a link is, when it is more than a page. */
  activity?: LinkShown['activity'];
  /** Nothing in this package says when it is completed. */
  untracked?: boolean;
  /** A package made with H5P. */
  format?: 'h5p';
  /** What a file is. */
  fileType?: FileShown['fileType'];
  thumbnailUrl: string | null;
  /** How many courses have it now. */
  usedInCourses: number;
  /** As it was read: a change to it is refused once it is newer. */
  updatedAt: string;
  /** The course an uploaded video is the whole of: the card opens it. */
  courseId?: string;
  /** The picture chosen for that course. */
  coverPhoto?: string | null;
  coverVersion?: string | null;
}

export type LibraryView = PageLoad<LibraryState, LibraryCard> & {
  /** How many items fit the search and the type, over all pages. */
  total: number;
  /** Set when the whole library is empty: whether that is because everything was archived. */
  hasArchived?: boolean;
  /** Package filters remain available across search, paging and archives. */
  hasPackageItems?: boolean;
  /** The package type in the address no longer applies to this library. */
  refusedType?: boolean;
};

const courseOf = ({ courseId, coverPhoto, coverVersion }: LibraryItem) =>
  courseId ? { courseId, coverPhoto, coverVersion } : {};

const contentOf = ({ content }: LibraryItem) => {
  if (content.kind === 'lti' && content.activity === 'assessment') {
    return { assessment: content, activity: content.activity };
  }
  if (content.kind === 'scorm') {
    const { untracked, format } = content;
    return { ...(untracked && { untracked }), ...(format && { format }) };
  }
  if (content.kind === 'other' || content.kind === 'lti' || content.kind === 'cmi5') {
    return {};
  }
  return content.kind === 'page' ? { pageId: content.pageId } : { content };
};

export const toLibraryCard = (item: LibraryItem): LibraryCard => ({
  id: item.id,
  title: item.title,
  description: item.description?.trim() || null,
  kind: item.content.kind,
  ...(item.content.kind === 'scorm' || item.content.kind === 'cmi5'
    ? { packageInfo: packageInfo(item) }
    : {}),
  ...contentOf(item),
  ...(item.content.kind === 'link' && item.content.activity
    ? { activity: item.content.activity }
    : {}),
  ...fileShownOf(item.content),
  thumbnailUrl: item.thumbnailUrl,
  usedInCourses: item.usedInCourses,
  updatedAt: item.updatedAt,
  ...courseOf(item),
});

/** The item the address asks for. Without one that is offered now, there is just the list. */
export async function loadLibraryCard(id: string | null): Promise<LibraryCard | undefined> {
  const answer = id === null ? null : await fetchLibraryItem(id);
  return answer?.ok && answer.data.archivedAt === null ? toLibraryCard(answer.data) : undefined;
}

/** Asked only of a library with nothing to show, which has no search box to find them with. */
async function archivedToo(state: LibraryState, total: number) {
  if (total > 0 || state.archived || isFiltered(state)) {
    return {};
  }
  const answer = await fetchLibrary(ANY_ARCHIVED_QUERY);
  return { hasArchived: answer.ok && answer.data.total > 0 };
}

/** The items for the state in the address, or the reason there are none. */
export async function loadLibrary(state: LibraryState): Promise<LibraryView> {
  let total = 0;
  let hasPackageItems: boolean | undefined;
  let refusedType = false;
  const ask = async (asked: LibraryState) => {
    const packageFilter = isPackageLibraryType(asked.type);
    const answer = await fetchLibrary(libraryApiQuery(asked));
    if (!answer.ok) {
      refusedType =
        packageFilter &&
        answer.kind === 'invalid' &&
        answer.paths.length === 1 &&
        answer.paths[0] === 'query.kind';
      return answer;
    }
    total = answer.data.total;
    hasPackageItems = answer.data.hasPackageItems;
    refusedType = packageFilter && hasPackageItems === false;
    const { items, nextCursor } = answer.data;
    return { ok: true as const, data: { items: items.map(toLibraryCard), nextCursor } };
  };
  const first = await loadPage(state, ask);
  const recoveredType = refusedType;
  const view = recoveredType
    ? await loadPage(withFilters(first.state, { type: null }), ask)
    : first;
  return {
    ...view,
    total,
    ...(hasPackageItems === undefined ? {} : { hasPackageItems }),
    ...(recoveredType ? { refusedType: true } : {}),
    ...(view.kind === 'rows' ? await archivedToo(view.state, total) : {}),
  };
}

/** Own lists courses separately and needs only the library's presence signal. */
export async function libraryHasPackageItems(): Promise<boolean> {
  // Presence is company-wide. A page filter keeps uploaded courses out of this read.
  const answer = await fetchLibrary('kind=page&limit=1');
  return answer.ok && answer.data.hasPackageItems === true;
}
