'use client';

import type { LearnerStatus } from '@open-lms/contracts';
import { Button, ConfirmDialog, EmptyState, UsersIcon } from '@open-lms/maker-ui';
import { useState, type JSX, type ReactNode } from 'react';
import type { Abilities } from '../_course/abilities';
import { ChangeMessage, SectionProblem, useLast } from '../_course/section-parts';
import { changeOwnDueAction } from '../_actions/actions';
import { ChangeDue } from '../_due/ChangeDue';
import { dueChanged } from '../_due/due-copy';
import { EnrolPeople } from '../_enrol/EnrolPeople';
import { PastEnd } from '../../../_list/PastEnd';
import { Card } from '../../../_ui/parts';
import type { FileExport } from '../../../_ui/useFileExport';
import { Pager } from '../_list/Pager';
import {
  LEARNERS_COPY as C,
  learnersCount,
  learnersProblem,
  NOBODY,
  removeTitle,
  SHOW_ALL,
} from './learners-copy';
import { LearnersBar } from './LearnersBar';
import { LearnerDialog } from './LearnerDialog';
import { LearnersList } from './LearnersList';
import type { LearnersView } from './load';
import * as S from './styles';
import { useLearnerActions, type LearnerActions } from './useLearnerActions';
import { useLearnerList } from './useLearnerList';
import { pageHref } from './usePages';

type Listed = Extract<LearnersView, { kind: 'learners' }>;
type LearnerList = ReturnType<typeof useLearnerList>;

interface LearnersProps {
  view: Listed;
  list: LearnerList;
  actions?: LearnerActions;
}

type NothingProps = Pick<LearnersProps, 'view' | 'list'> & { canEnrol: boolean };

/** Nobody is on this page, among those the filter leaves, or in the course at all. */
function Nothing({ view, list, canEnrol }: NothingProps): JSX.Element {
  const icon = <UsersIcon />;
  if (view.after !== null) {
    return <PastEnd icon={icon} href={pageHref(list.address, null)} />;
  }
  if (view.status === 'all') {
    const body = canEnrol ? C.emptyCanEnrol : C.emptyReadOnly;
    return <EmptyState icon={icon} title={C.emptyTitle} body={body} />;
  }
  const everyone = (
    <Button variant="secondary" onClick={list.everyone}>
      {SHOW_ALL}
    </Button>
  );
  return <EmptyState icon={icon} title={NOBODY[view.status]} action={everyone} />;
}

function Learners({ view, list, actions }: LearnersProps): JSX.Element {
  const { pending, list: rows, go } = list.pages;
  const none = view.rows.length === 0;
  const [seen, setSeen] = useState<string | null>(null);
  // By its key, so the dialog shows what a change made of it.
  const open = view.rows.find(({ key }) => key === seen);
  return (
    <S.Stack ref={rows} tabIndex={-1}>
      {none ? (
        <Card>
          <Nothing {...{ view, list }} canEnrol={actions !== undefined} />
        </Card>
      ) : (
        <LearnersList rows={view.rows} busy={pending} onOpen={({ key }) => setSeen(key)} />
      )}
      {open ? <LearnerDialog row={open} actions={actions} onClose={() => setSeen(null)} /> : null}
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

interface OwnDueProps {
  courseId: string;
  view: LearnersSectionProps['view'];
  actions: LearnerActions;
}

function OwnDue({ courseId, view, actions }: OwnDueProps): JSX.Element | null {
  const { dating: row, changeDue, say } = actions;
  const close = () => changeDue(null);
  const rows = view.kind === 'learners' ? view.rows : [];
  // As the list has it now, or else as it was when this was opened.
  const own = rows.find(({ key }) => key === row?.key)?.own ?? row?.own;
  return row && own ? (
    <ChangeDue
      name={row.name}
      due={own.due}
      note={own.note}
      send={(due, was) => changeOwnDueAction(courseId, row.userId, due, was)}
      onSaved={() => {
        say(dueChanged(row.name));
        close();
      }}
      onClose={close}
    />
  ) : null;
}

export interface LearnersSectionProps {
  course: { id: string; title: string };
  view: Exclude<LearnersView, { kind: 'missing' }>;
  /** The page's own address, without the filter and the position in the list. */
  base: string;
  abilities: Abilities;
  /** Opens the enrol dialog with the page. */
  enrolNow?: boolean;
  /** False for a manager of some teams, who is given only their people. */
  everyone?: boolean;
}

/** The filter and the file are there once anyone was ever enrolled. */
const hasBar = ({ status, rows, after }: Listed): boolean =>
  rows.length > 0 || after !== null || status !== 'all';

interface TopProps extends Pick<LearnersSectionProps, 'view'> {
  file: FileExport;
  everyone?: boolean;
  onFilter: (status: LearnerStatus) => void;
  /** Enrolling, for who may and where the page has no picture to offer it on. */
  children: ReactNode;
}

function Top({ file, view, everyone, onFilter, children }: TopProps): JSX.Element | null {
  if (view.kind === 'learners' && hasBar(view)) {
    const nobody = view.rows.length === 0;
    return (
      <LearnersBar {...{ file, nobody, everyone, onFilter }} status={view.status}>
        {children}
      </LearnersBar>
    );
  }
  return children ? <S.Head>{children}</S.Head> : null;
}

/** Who is enrolled and how far they are, with enrolling and removing for those who may. */
export function LearnersSection(props: LearnersSectionProps): JSX.Element {
  const { course, view, base, abilities, enrolNow = false, everyone } = props;
  const actions = useLearnerActions(course.id);
  const name = useLast(actions.asking?.name);
  const list = useLearnerList(course, view, base);
  return (
    <S.Section aria-label={C.title}>
      <Top view={view} file={list.file} everyone={everyone} onFilter={list.filter}>
        {abilities.enrol ? (
          <EnrolPeople course={course} startOpen={enrolNow} onSaid={actions.say} />
        ) : null}
      </Top>
      <ChangeMessage message={list.refused ?? actions.message} />
      {view.kind === 'problem' ? (
        <SectionProblem text={learnersProblem(view.problem)} />
      ) : (
        <Learners {...{ view, list }} actions={abilities.remove ? actions : undefined} />
      )}
      <OwnDue courseId={course.id} view={view} actions={actions} />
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
