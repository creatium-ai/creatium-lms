'use client';

import type { RestorableCourse } from '@open-lms/contracts';
import type { JSX } from 'react';
import { LocalDate } from '../../../../(learner)/_courses/LocalDate';
import { TouchButton } from '../../../_ui/TouchButton';
import { holdsText } from '../_copy/courses';
import { deleteNowLabel, DELETED_COPY as C, restoreLabel } from './copy';
import * as S from './styles';
import type { DeletedChanges } from './useDeletedChanges';

type Changes = Pick<DeletedChanges, 'busy' | 'restore' | 'ask'>;

/** What it holds and its category, as far as it has them. */
const about = ({ moduleCounts, category }: RestorableCourse): string =>
  [moduleCounts ? holdsText(moduleCounts) : null, category].filter(Boolean).join(' • ');

function Times({ deletedAt, deletedBy, keptUntil }: RestorableCourse): JSX.Element {
  return (
    <S.Facts>
      <S.Fact>
        {C.deletedOn} <LocalDate iso={deletedAt} short dayFirst />
        {deletedBy ? ` by ${deletedBy}` : null}
      </S.Fact>{' '}
      <S.Fact>
        {C.keptUntil} <LocalDate iso={keptUntil} short dayFirst />
      </S.Fact>
    </S.Facts>
  );
}

function Row({ course, busy, restore, ask }: Changes & { course: RestorableCourse }): JSX.Element {
  const { title } = course;
  const holds = about(course);
  return (
    <S.Row>
      <S.About>
        <S.Name>{title}</S.Name>
        {holds ? <S.Facts>{holds}</S.Facts> : null}
        <Times {...course} />
      </S.About>
      <S.Changes>
        <TouchButton
          variant="secondary"
          aria-label={restoreLabel(title)}
          loading={busy === course.id}
          onClick={() => restore(course)}
        >
          {C.restore}
        </TouchButton>
        <S.DeleteNow
          variant="tertiary"
          aria-label={deleteNowLabel(title)}
          onClick={() => ask(course)}
        >
          {C.deleteNow}
        </S.DeleteNow>
      </S.Changes>
    </S.Row>
  );
}

export interface DeletedRowsProps {
  courses: readonly RestorableCourse[];
  /** Another page or search is on its way. */
  pending: boolean;
  changes: Changes;
}

/** The deleted courses, the one deleted last first. */
export const DeletedRows = ({ courses, pending, changes }: DeletedRowsProps): JSX.Element => (
  <S.Rows aria-label={C.region} aria-busy={pending || undefined}>
    {courses.map((course) => (
      <Row key={course.id} course={course} {...changes} />
    ))}
  </S.Rows>
);
