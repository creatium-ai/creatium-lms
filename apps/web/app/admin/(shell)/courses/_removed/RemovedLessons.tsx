'use client';

import type { RemovedItem } from '@open-lms/contracts';
import { Button, Dialog } from '@open-lms/maker-ui';
import { useRef, useState, type JSX } from 'react';
import { LocalDate } from '../../../../(learner)/_courses/LocalDate';
import { TouchButton } from '../../../_ui/TouchButton';
import { KIND_LABEL } from '../_copy/kinds';
import { ChangeMessage } from '../_course/section-parts';
import { EditButton } from '../_outline/details-styles';
import { REMOVED_COPY as C, restoreLessonLabel } from './copy';
import type { RemovedView } from './load';
import { Older } from './Older';
import * as S from './styles';
import { useRemovedList, type RemovedList } from './useRemovedList';
import { useRestoring, type Restoring, type RestoringOf } from './useRestoring';

type RowProps = Pick<Restoring, 'busy' | 'restore' | 'published'> & { lesson: RemovedItem };

function Row({ lesson, busy, restore, published }: RowProps): JSX.Element {
  const { id, title, kind, started, removedAt, keptUntil } = lesson;
  return (
    <S.Row>
      <S.About>
        <S.Name as="h3">{title}</S.Name>
        <S.Facts>
          {KIND_LABEL[kind] ? <S.Fact>{KIND_LABEL[kind]}</S.Fact> : null}{' '}
          <S.Fact>
            {C.removed} <LocalDate iso={removedAt} short dayFirst />
          </S.Fact>
        </S.Facts>
        <S.Facts>
          {C.keptUntil} <LocalDate iso={keptUntil} short dayFirst />
        </S.Facts>
        {started ? <S.Facts>{C.started}</S.Facts> : null}
      </S.About>
      <TouchButton
        variant="secondary"
        aria-label={restoreLessonLabel(title, published)}
        loading={busy === id}
        onClick={(event) => void restore(lesson, event.currentTarget)}
      >
        {published ? C.restorePublished : C.restore}
      </TouchButton>
    </S.Row>
  );
}

function Rows({ removed, ...restoring }: { removed: RemovedList } & Restoring): JSX.Element {
  const { lessons, next } = removed.list;
  const rows = useRef<HTMLUListElement>(null);
  return (
    <>
      {lessons.length === 0 && next === null ? <S.Facts>{C.none}</S.Facts> : null}
      <S.Rows ref={rows} tabIndex={-1} aria-label={C.title}>
        {lessons.map((lesson) => (
          <Row key={lesson.id} lesson={lesson} {...restoring} />
        ))}
      </S.Rows>
      <Older removed={removed} rows={rows} />
    </>
  );
}

function Lessons({
  removed,
  ...restoring
}: { removed: RemovedList | null } & Restoring): JSX.Element {
  return (
    <S.Body>
      <S.Message ref={restoring.message} tabIndex={-1}>
        <ChangeMessage message={restoring.said} />
      </S.Message>
      {removed ? <Rows removed={removed} {...restoring} /> : <S.Facts>{C.unavailable}</S.Facts>}
    </S.Body>
  );
}

export interface RemovedLessonsProps extends RestoringOf {
  view: RemovedView | null;
}

const EMPTY: RemovedView = { lessons: [], next: null };

/**
 * The way to the lessons that were taken out of a course, and back in with them. It stays once the
 * last one is back, as the focus returns to it from the dialog.
 */
export function RemovedLessons({ view, ...of }: RemovedLessonsProps): JSX.Element | null {
  const hadSome = useRef(false);
  const first = view ?? EMPTY;
  hadSome.current ||= first.lessons.length > 0;
  const [open, setOpen] = useState(false);
  const removed = useRemovedList(of.courseId, first);
  const { clear, ...restoring } = useRestoring({
    ...of,
    view: first,
    onGone: removed.drop,
    onRead: removed.show,
  });
  const close = () => {
    setOpen(false);
    clear();
  };
  return hadSome.current ? (
    <>
      <EditButton type="button" onClick={() => setOpen(true)}>
        {C.title}
      </EditButton>
      <Dialog
        open={open}
        onClose={close}
        title={C.title}
        description={restoring.published ? `${C.lead} ${C.published}` : C.lead}
        size="form"
        phone="sheet"
        actions={<Button onClick={close}>{C.done}</Button>}
      >
        <Lessons removed={view ? removed : null} clear={clear} {...restoring} />
      </Dialog>
    </>
  ) : null;
}
