'use client';

import {
  roomIsOpen,
  type CourseSessions,
  type SessionDate,
  type SessionLesson,
} from '@open-lms/contracts';
import {
  Button,
  Lozenge,
  Notice,
  RowList,
  SectionCard,
  type RowListItem,
} from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import { SessionTime } from '../../../../_ui/SessionTime';
import { countText, SESSIONS_COPY as C, whereText } from './copy';
import { DateDialog } from './DateDialog';
import type { SessionsView } from './load';
import { NumbersDialog, PeopleDialog } from './PeopleDialog';
import * as S from './styles';

/** The dialog that is open: the people of a date, or its fields. No date: a new one. */
interface Asking {
  kind: 'people' | 'fields';
  lesson: SessionLesson;
  date: SessionDate | null;
}
type Ask = (asking: Asking) => void;

const toRow = (date: SessionDate, onOpen: (() => void) | undefined): RowListItem => ({
  key: date.id,
  title: <SessionTime startsAt={date.startsAt} endsAt={date.endsAt} />,
  caption: `${whereText(date)}. ${countText(date)}`,
  badge: date.canceled ? <Lozenge tone="neutral">{C.canceled}</Lozenge> : undefined,
  onClick: onOpen,
});

type May = Pick<CourseSessions, 'canPlan' | 'canSeePeople' | 'canMark' | 'hasMeetingRoom'>;

const canChange = ({ canPlan }: May, { coming }: SessionLesson, date: SessionDate): boolean =>
  canPlan && !date.canceled && coming.some(({ id }) => id === date.id);

/** Whoever plans the dates or marks the people leads the meeting. */
const canJoin = ({ canPlan, canMark }: May, date: SessionDate): boolean =>
  date.meetingRoom === true && !date.canceled && (canPlan || canMark);

/** A date that goes on is listed with the past ones, where nobody would look for it. */
const goesOn = (date: SessionDate): boolean =>
  date.meetingRoom === true && roomIsOpen(date, Date.now());

interface LessonProps {
  lesson: SessionLesson;
  may: May;
  ask: Ask;
}

function Lesson({ lesson, may, ask }: LessonProps): JSX.Element {
  const { canPlan, canSeePeople } = may;
  // For someone who only plans, a date that is over has nothing behind it.
  const rows = (dates: readonly SessionDate[]) =>
    dates.map((date) =>
      toRow(
        date,
        canSeePeople || canChange(may, lesson, date) || canJoin(may, date)
          ? () => ask({ kind: 'people', lesson, date })
          : undefined,
      ),
    );
  return (
    <S.Lesson>
      <S.Head>
        <h3>{lesson.title}</h3>
        {canPlan ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => ask({ kind: 'fields', lesson, date: null })}
          >
            {C.add}
          </Button>
        ) : null}
      </S.Head>
      {lesson.coming.length > 0 ? (
        <RowList aria-label={lesson.title} items={rows(lesson.coming)} />
      ) : (
        <S.Quiet>{C.none}</S.Quiet>
      )}
      {lesson.past.length > 0 ? (
        <S.Past open={lesson.past.some(goesOn)}>
          <summary>{C.past}</summary>
          <RowList aria-label={C.past} items={rows(lesson.past)} />
        </S.Past>
      ) : null}
    </S.Lesson>
  );
}

interface OpenProps {
  courseId: string;
  asking: Asking;
  may: May;
  ask: (asking: Asking | null) => void;
}

function Open({ courseId, asking, may, ask }: OpenProps): JSX.Element {
  const router = useRouter();
  const { kind, lesson, date } = asking;
  const close = () => ask(null);
  // The numbers of the list, and how far a learner is, can be others now.
  const closeAndRead = () => {
    close();
    router.refresh();
  };
  if (kind === 'fields' || date === null) {
    const about = { courseId, itemId: lesson.id, was: date };
    const hasRoom = may.hasMeetingRoom === true;
    return <DateDialog {...about} hasRoom={hasRoom} onSaved={closeAndRead} onClose={close} />;
  }
  const OneDate = may.canSeePeople ? PeopleDialog : NumbersDialog;
  return (
    <OneDate
      courseId={courseId}
      lesson={lesson.title}
      date={date}
      canPlan={canChange(may, lesson, date)}
      canJoin={canJoin(may, date)}
      onChange={() => ask({ kind: 'fields', lesson, date })}
      onClose={closeAndRead}
    />
  );
}

export interface SessionsSectionProps {
  courseId: string;
  view: SessionsView;
}

/** The dates of a course's classroom sessions, and who is on each. */
export function SessionsSection({ courseId, view }: SessionsSectionProps): JSX.Element {
  const router = useRouter();
  const [asking, setAsking] = useState<Asking | null>(null);
  const again = (
    <Button size="sm" variant="secondary" onClick={() => router.refresh()}>
      {C.retry}
    </Button>
  );
  return (
    <SectionCard title={C.title}>
      {view === null ? (
        <Notice tone="warning" action={again}>
          {C.unread}
        </Notice>
      ) : (
        <S.Stack>
          {view.lessons.map((lesson) => (
            <Lesson key={lesson.id} lesson={lesson} may={view} ask={setAsking} />
          ))}
        </S.Stack>
      )}
      {asking && view ? (
        <Open
          key={`${asking.kind}-${asking.date?.id ?? 'new'}`}
          courseId={courseId}
          asking={asking}
          may={view}
          ask={setAsking}
        />
      ) : null}
    </SectionCard>
  );
}
