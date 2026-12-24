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

function Tile({ item }: { item: LibraryCard }): JSX.Element {
  return (
    <MediaCard
      image={useCoursePicture(item)}
      title={item.title}
      meta={item.description ?? undefined}
      note={item.courseId ? C.uploaded : kindAndUse(item.kind, item.usedInCourses)}
      {...(item.courseId ? uploaded(item.courseId) : {})}
    />
  );
}

export interface LibraryGridProps {
  items: readonly LibraryCard[];
  busy: boolean;
}

/** The items as cards with a picture, three across on a wide screen. */
export function LibraryGrid({ items, busy }: LibraryGridProps): JSX.Element {
  return (
    <Grid aria-label={C.list} aria-busy={busy || undefined}>
      {items.map((item) => (
        <li key={item.id}>
          <Tile item={item} />
        </li>
      ))}
    </Grid>
  );
}
