'use client';

import { MediaCard } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ShellLink } from '../../../_ui/parts';
import { coursePath } from '../_course/model';
import { useCoursePicture } from '../_cover/useCoursePicture';
import { Grid } from '../_list/styles';
import { kindAndUse, LIBRARY_COPY as C } from './copy';
import type { LibraryCard } from './load';

/** An uploaded video opens where it is changed and assigned. */
const uploaded = (courseId: string) => ({
  href: coursePath(courseId),
  linkComponent: ShellLink,
});

type OnWrite = (item: LibraryCard) => void;

function Tile({ item, onWrite }: { item: LibraryCard; onWrite: OnWrite }): JSX.Element {
  const isPage = item.pageId !== undefined;
  return (
    <MediaCard
      image={useCoursePicture(item)}
      title={item.title}
      meta={item.description ?? undefined}
      note={item.courseId ? C.uploaded : kindAndUse(item, item.usedInCourses)}
      {...(item.courseId ? uploaded(item.courseId) : {})}
      {...(isPage ? { onClick: () => onWrite(item) } : {})}
    />
  );
}

export interface LibraryGridProps {
  items: readonly LibraryCard[];
  busy: boolean;
  /** Opens a page to go on writing it. */
  onWrite: OnWrite;
}

/** The items as cards with a picture, three across on a wide screen. */
export function LibraryGrid({ items, busy, onWrite }: LibraryGridProps): JSX.Element {
  return (
    <Grid aria-label={C.list} aria-busy={busy || undefined}>
      {items.map((item) => (
        <li key={item.id}>
          <Tile item={item} onWrite={onWrite} />
        </li>
      ))}
    </Grid>
  );
}
