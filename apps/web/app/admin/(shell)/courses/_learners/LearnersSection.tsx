'use client';

import { ConfirmDialog } from '@open-lms/maker-ui';
import { useState, type JSX, type ReactNode } from 'react';
import type { Abilities } from '../_course/abilities';
import { ChangeMessage, SectionProblem, useLast } from '../_course/section-parts';
import { changeDatesAction, changeOwnDueAction } from '../_actions/actions';
import { ChangeDue } from '../_due/ChangeDue';
import { dueChanged } from '../_due/due-copy';
import { CourseGroups } from '../_groups/CourseGroups';
import { EnrolPeople } from '../_enrol/EnrolPeople';
import { MarkDialogs } from '../_mark/MarkDialogs';
import { Card } from '../../../_ui/parts';
import { Pager } from '../_list/Pager';
import { LEARNERS_COPY as C, learnersCount, learnersProblem, removeTitle } from './learners-copy';
import { LearnersBar } from './LearnersBar';
import { LearnerDialog } from './LearnerDialog';
import { ChangeDates } from './ChangeDates';
import { datesSaved } from './dates-copy';
import { BulkDates } from './BulkDates';
import { amongQuery } from './learner-filter';
import type { LearnersView, Listed } from './load';
import type { LearnerRow } from './model';
import { NoLearners } from './NoLearners';
import * as S from './styles';
import { useLearnerActions, type LearnerActions } from './useLearnerActions';
import { useLearnerList } from './useLearnerList';

type LearnerList = ReturnType<typeof useLearnerList>;

interface LearnersProps {
  courseId: string;
  view: Listed;
  list: LearnerList;
  actions?: LearnerActions;
}

/** Everyone the filter leaves, on every page of the list. */
const whoOf = ({ status, among }: Listed) => ({ status, ...amongQuery(among ?? null) });

function Learners({ courseId, view, list, actions }: LearnersProps): JSX.Element {
  const { pending, list: rows, go } = list.pages;
  const none = view.rows.length === 0;
  const [seen, setSeen] = useState<string | null>(null);
  const onClose = () => setSeen(null);
  // By its key, so the dialog shows what a change made of it.
  const open = view.rows.find(({ key }) => key === seen);
  return (
    <S.Stack ref={rows} tabIndex={-1} role="group" aria-label={C.table}>
      {none ? (
        <Card>
          <NoLearners {...{ view, list }} canEnrol={actions !== undefined} />
        </Card>
      ) : (
        <BulkDates
          key={`${courseId}/${list.address}/${view.after}`}
          courseId={actions && courseId}
          rows={view.rows}
          busy={pending}
          onOpen={({ key }) => setSeen(key)}
          listRef={rows}
          filter={view.next || view.after ? whoOf(view) : undefined}
          onSaid={(words) => actions?.say(words)}
        />
      )}
      {open ? <LearnerDialog {...{ courseId, actions, onClose }} row={open} /> : null}
      {view.after === null && view.next === null ? null : (
        <Pager
          label={C.pages}
          count={learnersCount(view.rows.length)}
          filters={list.address}
          after={view.after}
          next={view.next}
          pending={pending}
          onPage={go}
        />
      )}
    </S.Stack>
  );
}

interface PersonDatesProps {
  courseId: string;
  view: LearnersSectionProps['view'];
  actions: LearnerActions;
}

/** The person's row as the list has it now, or else as it was when the dialog was opened. */
function freshOf(view: LearnersSectionProps['view'], row: LearnerRow) {
  const now = view.kind === 'learners' ? view.rows.find(({ key }) => key === row.key) : undefined;
  return { own: now?.own ?? row.own, end: now?.end ?? row.end };
}

function PersonDates({ courseId, view, actions }: PersonDatesProps): JSX.Element | null {
  const { dating: row, closeDates: close, say } = actions;
  if (!row) {
    return null;
  }
  const { own, end } = freshOf(view, row);
  const saved = (words: string) => () => {
    say(words);
    close();
  };
  if (end) {
    return (
      <ChangeDates
        name={row.name}
        due={own?.due}
        note={own?.note}
        endsAt={end.at}
        send={(change) => changeDatesAction(courseId, row.userId, change)}
        onSaved={saved(datesSaved(row.name))}
        onClose={close}
      />
    );
  }
  // A server from before there was an end of access has only the due date to change.
  return own ? (
    <ChangeDue
      name={row.name}
      due={own.due}
      note={own.note}
      send={(due, was) => changeOwnDueAction(courseId, row.userId, due, was)}
      onSaved={saved(dueChanged(row.name))}
      onClose={close}
    />
  ) : null;
}

export interface LearnersSectionProps {
  /** A report for the people selected by the filters above it. */
  children?: ReactNode;
  course: { id: string; title: string };
  view: Exclude<LearnersView, { kind: 'missing' }>;
  /** The page's own address, without the filter and the position in the list. */
  base: string;
  abilities: Abilities;
  /** Opens the enrol dialog with the page. */
  enrolNow?: boolean;
  /** False for a manager of some teams, who is given only their people. */
  everyone?: boolean;
  /** Whether this is the place to change the groups of the course. */
  withGroups?: boolean;
}

/** The filter and the file are there once anyone was ever enrolled. */
const hasBar = ({ status, among, rows, after }: Listed): boolean =>
  rows.length > 0 || after !== null || status !== 'all' || Boolean(among);

interface TopProps extends Pick<LearnersSectionProps, 'view' | 'abilities' | 'everyone'> {
  list: LearnerList;
  /** Enrolling, for who may and where the page has no picture to offer it on. */
  children: ReactNode;
}

function Top({ list, view, abilities, everyone, children }: TopProps): JSX.Element | null {
  if (view.kind === 'learners' && hasBar(view)) {
    return (
      <LearnersBar {...{ list, view, everyone }} groups={abilities.readGroups}>
        {children}
      </LearnersBar>
    );
  }
  return children ? <S.Head>{children}</S.Head> : null;
}

/** The way to the groups of the course, where it has people to put in them. */
const Groups = ({ course, view, abilities, withGroups }: LearnersSectionProps) =>
  withGroups && abilities.remove && view.kind === 'learners' && hasBar(view) ? (
    <CourseGroups courseId={course.id} />
  ) : null;

/** Who is enrolled and how far they are, with enrolling and removing for those who may. */
export function LearnersSection(props: LearnersSectionProps): JSX.Element {
  const { course, view, base, abilities, enrolNow = false, everyone } = props;
  const list = useLearnerList(course, view, base);
  const rows = view.kind === 'learners' ? view.rows : [];
  const actions = useLearnerActions(course.id, { view, rows, list: list.pages.list });
  const name = useLast(actions.asking?.name);
  return (
    <S.Section aria-label={C.title}>
      <Top {...{ list, view, abilities, everyone }}>
        {abilities.enrol ? (
          <EnrolPeople course={course} startOpen={enrolNow} onSaid={actions.say} />
        ) : null}
      </Top>
      <Groups {...props} />
      {props.children}
      <ChangeMessage message={list.refused ?? actions.message} />
      {view.kind === 'problem' ? (
        <SectionProblem text={learnersProblem(view.problem)} />
      ) : (
        <Learners
          courseId={course.id}
          {...{ view, list }}
          actions={abilities.remove ? actions : undefined}
        />
      )}
      <PersonDates courseId={course.id} view={view} actions={actions} />
      <MarkDialogs marks={actions.marks} rows={rows} />
      <ConfirmDialog
        open={actions.asking !== null}
        onClose={actions.cancel}
        onConfirm={() => void actions.remove()}
        title={removeTitle(name, course.title)}
        message={C.removeBody}
        confirmLabel={C.remove}
        tone="danger"
        loading={actions.busy}
      />
    </S.Section>
  );
}
