'use client';

import { ConfirmDialog, EmptyState, UsersIcon } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import type { Abilities } from '../_course/abilities';
import { ChangeMessage, SectionProblem, useLast } from '../_course/section-parts';
import { changeOwnDueAction } from '../_actions/actions';
import { ChangeDue } from '../_due/ChangeDue';
import { dueChanged } from '../_due/due-copy';
import { EnrolPeople } from '../_enrol/EnrolPeople';
import { PastEnd } from '../../../_list/PastEnd';
import { Card } from '../../../_ui/parts';
import { Pager } from '../_list/Pager';
import { LEARNERS_COPY as C, learnersCount, learnersProblem, removeTitle } from './learners-copy';
import { LearnerDialog } from './LearnerDialog';
import { LearnersList } from './LearnersList';
import type { LearnersView } from './load';
import * as S from './styles';
import { useLearnerActions, type LearnerActions } from './useLearnerActions';
import { pageHref, usePages } from './usePages';

interface LearnersProps {
  view: Extract<LearnersView, { kind: 'learners' }>;
  base: string;
  actions?: LearnerActions;
}

interface NothingProps {
  after: string | null;
  base: string;
  canEnrol: boolean;
}

function Nothing({ after, base, canEnrol }: NothingProps): JSX.Element {
  return (
    <Card>
      {after === null ? (
        <EmptyState
          icon={<UsersIcon />}
          title={C.emptyTitle}
          body={canEnrol ? C.emptyCanEnrol : C.emptyReadOnly}
        />
      ) : (
        <PastEnd icon={<UsersIcon />} href={pageHref(base, null)} />
      )}
    </Card>
  );
}

function Learners({ view, base, actions }: LearnersProps): JSX.Element {
  const { pending, list, go } = usePages(base, view.after);
  const none = view.rows.length === 0;
  const [seen, setSeen] = useState<string | null>(null);
  // By its key, so the dialog shows what a change made of it.
  const open = view.rows.find(({ key }) => key === seen);
  return (
    <S.Stack ref={list} tabIndex={-1}>
      {none ? (
        <Nothing after={view.after} base={base} canEnrol={actions !== undefined} />
      ) : (
        <LearnersList rows={view.rows} busy={pending} onOpen={({ key }) => setSeen(key)} />
      )}
      {open ? <LearnerDialog row={open} actions={actions} onClose={() => setSeen(null)} /> : null}
      {view.after === null && view.next === null ? null : (
        <Pager
          label={C.pages}
          count={learnersCount(view.rows.length)}
          filters={base}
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
  /** The page's own address, without the position in the list. */
  base: string;
  abilities: Abilities;
  /** Opens the enrol dialog with the page. */
  enrolNow?: boolean;
  /** False for a manager of some teams, who is given only their people. */
  everyone?: boolean;
}

/** Who is enrolled and how far they are, with enrolling and removing for those who may. */
export function LearnersSection(props: LearnersSectionProps): JSX.Element {
  const { course, view, base, abilities, enrolNow = false, everyone = true } = props;
  const actions = useLearnerActions(course.id);
  const name = useLast(actions.asking?.name);
  return (
    <S.Section aria-label={C.title}>
      <S.Head>
        {view.kind === 'learners' && view.rows.length > 0 ? (
          <S.Lead>{everyone ? C.everyone : C.teams}</S.Lead>
        ) : null}
        {abilities.enrol ? (
          <EnrolPeople course={course} startOpen={enrolNow} onSaid={actions.say} />
        ) : null}
      </S.Head>
      <ChangeMessage message={actions.message} />
      {view.kind === 'problem' ? (
        <SectionProblem text={learnersProblem(view.problem)} />
      ) : (
        <Learners view={view} base={base} actions={abilities.remove ? actions : undefined} />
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
