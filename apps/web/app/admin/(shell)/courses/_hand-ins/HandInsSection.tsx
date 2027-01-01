'use client';

import type { HandInRow } from '@open-lms/contracts';
import {
  Button,
  Lozenge,
  Notice,
  RowList,
  SectionCard,
  ToggleGroup,
  type RowListItem,
} from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type JSX } from 'react';
import { LocalDate } from '../../../../(learner)/_courses/LocalDate';
import { gotText, HAND_IN_COPY as C, learnerName, STATE } from './copy';
import type { HandInsView } from './load';
import { ReviewDialog } from './ReviewDialog';
import * as S from './styles';
import { useHandIns } from './useHandIns';

const SHOWN = [
  { value: 'waiting', label: C.waiting },
  { value: 'reviewed', label: C.reviewed },
] as const;

type List = ReturnType<typeof useHandIns>;

const toItem = (row: HandInRow, onOpen: (row: HandInRow) => void): RowListItem => ({
  key: row.id,
  title: learnerName(row.learner),
  caption: (
    <>
      {row.lesson.title}, <LocalDate iso={row.handedInAt} dayFirst />
      {row.peer ? `, ${gotText(row.peer.got, row.peer.asked)}` : null}
      {row.earlierRound ? `, ${C.earlierRound}` : null}
    </>
  ),
  badge: <Lozenge tone={STATE[row.state].tone}>{STATE[row.state].label}</Lozenge>,
  onClick: () => onOpen(row),
});

function Rows({ list, onOpen }: { list: List; onOpen: (row: HandInRow) => void }): JSX.Element {
  const isWaiting = list.show === 'waiting';
  if (list.rows.length === 0 && !list.failed) {
    return <S.Quiet>{isWaiting ? C.noneWaiting : C.noneReviewed}</S.Quiet>;
  }
  return (
    <RowList
      aria-label={isWaiting ? C.waiting : C.reviewed}
      items={list.rows.map((row) => toItem(row, onOpen))}
    />
  );
}

/** Reads the list again, or its next page, where the last read did not come through. */
function Unread({ list }: { list: List }): JSX.Element {
  const retry = (
    <Button size="sm" variant="secondary" onClick={() => void list.again()}>
      {C.retry}
    </Button>
  );
  return (
    <Notice tone="warning" action={retry}>
      {C.unread}
    </Notice>
  );
}

const More = ({ list }: { list: List }): JSX.Element => (
  <div>
    <Button
      variant="secondary"
      loading={list.busy}
      busyLabel={C.loading}
      onClick={() => void list.more()}
    >
      {C.more}
    </Button>
  </div>
);

const Filter = ({ list }: { list: List }): JSX.Element => (
  <ToggleGroup
    aria-label={C.filter}
    options={SHOWN}
    value={list.show}
    onChange={(show) => void list.choose(show === 'reviewed' ? 'reviewed' : 'waiting')}
  />
);

/** What came of the last answer. It has the focus then: the row that was opened has often gone. */
function Said({ said }: { said: { text: string } | null }): JSX.Element {
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (said) {
      line.current?.focus();
    }
  }, [said]);
  return (
    <S.Said ref={line} role="status" tabIndex={-1}>
      {said?.text}
    </S.Said>
  );
}

export interface HandInsSectionProps {
  courseId: string;
  view: HandInsView;
}

/** What learners handed in for the assignments of a course, and the answer to each. */
export function HandInsSection({ courseId, view }: HandInsSectionProps): JSX.Element {
  const router = useRouter();
  const list = useHandIns(courseId, view);
  const [open, setOpen] = useState<HandInRow | null>(null);
  const [said, setSaid] = useState<{ text: string } | null>(null);
  const onSaved = (text: string) => {
    setOpen(null);
    setSaid({ text });
    void list.again();
    // How far the learner is changed too.
    router.refresh();
  };
  const onClose = (isOutdated: boolean) => {
    setOpen(null);
    if (isOutdated) {
      void list.again();
    }
  };
  return (
    <SectionCard title={C.title} actions={<Filter list={list} />}>
      <S.Stack aria-busy={list.busy}>
        <Said said={said} />
        <Rows list={list} onOpen={setOpen} />
        <div role="alert">{list.failed ? <Unread list={list} /> : null}</div>
        {list.next !== null && !list.failed ? <More list={list} /> : null}
      </S.Stack>
      {open ? (
        <ReviewDialog
          key={open.id}
          courseId={courseId}
          row={open}
          onSaved={onSaved}
          onClose={onClose}
        />
      ) : null}
    </SectionCard>
  );
}
