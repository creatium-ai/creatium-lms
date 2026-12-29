'use client';

import { MediaCard, type MediaCardProps } from '@open-lms/maker-ui';
import type { JSX, Ref } from 'react';
import { ShellLink } from '../../../_ui/parts';
import type { CourseCard } from '../_course/model';
import { LIST_COPY } from '../_copy/courses';
import { useCoursePicture } from '../_cover/useCoursePicture';
import * as S from './styles';

/** What a card says of a course besides its name. */
export type CourseText = Pick<
  MediaCardProps,
  'label' | 'meta' | 'note' | 'progress' | 'titleLines'
>;

export interface CourseGridProps<Card extends CourseCard> {
  courses: readonly Card[];
  busy: boolean;
  /** Names the list; `Courses` when left out. */
  label?: string;
  /** One row on a wide screen, whatever there is of it. */
  oneRow?: boolean;
  /** Smaller cards, four beside each other on a wide screen. */
  small?: boolean;
  hrefOf: (course: Card) => string;
  textOf: (course: Card) => CourseText;
  ref?: Ref<HTMLUListElement>;
}

interface TileProps {
  course: CourseCard;
  text: CourseText;
  href: string;
}

function Tile({ course, text, href }: TileProps): JSX.Element {
  return (
    <MediaCard
      image={useCoursePicture(course)}
      title={course.title}
      {...text}
      href={href}
      linkComponent={ShellLink}
    />
  );
}

/** The courses as cards with a picture, one link each. */
export function CourseGrid<Card extends CourseCard>(props: CourseGridProps<Card>): JSX.Element {
  const { courses, busy, hrefOf, textOf, label = LIST_COPY.grid, oneRow, small, ref } = props;
  return (
    <S.Grid
      ref={ref}
      tabIndex={-1}
      aria-label={label}
      aria-busy={busy || undefined}
      data-row={oneRow || undefined}
      data-small={small || undefined}
    >
      {courses.map((course) => (
        <li key={course.id}>
          <Tile course={course} text={textOf(course)} href={hrefOf(course)} />
        </li>
      ))}
    </S.Grid>
  );
}
