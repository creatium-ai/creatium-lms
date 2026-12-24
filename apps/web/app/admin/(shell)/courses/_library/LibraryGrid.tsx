'use client';

import { MediaCard } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ShellLink } from '../../../_ui/parts';
import { coursePath } from '../_course/model';
import { useCoursePicture } from '../_cover/useCoursePicture';
import { Grid } from '../_list/styles';
import { ItemMenu, type AskItem } from './change/ItemMenu';
import { kindAndUse, LIBRARY_COPY as C } from './copy';
import type { LibraryCard } from './load';
import * as S from './styles';

/** An uploaded video opens where it is changed and assigned. */
const uploaded = (courseId: string) => ({
  href: coursePath(courseId),
  linkComponent: ShellLink,
});

function Tile({ item, onAsk }: { item: LibraryCard; onAsk: AskItem }): JSX.Element {
  const isPage = item.pageId !== undefined;
  return (
    <MediaCard
      image={useCoursePicture(item)}
      title={item.title}
      meta={item.description ?? undefined}
      note={item.courseId ? C.uploaded : kindAndUse(item, item.usedInCourses)}
      {...(item.courseId ? uploaded(item.courseId) : {})}
      {...(isPage ? { onClick: () => onAsk('edit', item) } : {})}
    />
  );
}

export interface LibraryGridProps {
  items: readonly LibraryCard[];
  busy: boolean;
  /** These were put away, so they can come back. */
  archived: boolean;
  onAsk: AskItem;
}

/** The items as cards with a picture, three across on a wide screen. */
export function LibraryGrid(props: LibraryGridProps): JSX.Element {
  const { items, busy, archived, onAsk } = props;
  return (
    <Grid aria-label={C.list} aria-busy={busy || undefined}>
      {items.map((item) => (
        <S.Cell key={item.id} data-menu={item.courseId === undefined || undefined}>
          <Tile item={item} onAsk={onAsk} />
          {item.courseId === undefined ? <ItemMenu {...{ item, archived, onAsk }} /> : null}
        </S.Cell>
      ))}
    </Grid>
  );
}
