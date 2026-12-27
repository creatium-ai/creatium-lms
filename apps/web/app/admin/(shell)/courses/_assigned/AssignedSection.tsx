'use client';

import { Button, ConfirmDialog } from '@open-lms/maker-ui';
import { useId, useState, type JSX } from 'react';
import { changeRuleDueAction } from '../_actions/actions';
import { ChangeMessage, SectionProblem, useLast } from '../_course/section-parts';
import { ChangeDue } from '../_due/ChangeDue';
import { dueChanged } from '../_due/due-copy';
import {
  ASSIGN_COPY as C,
  assignedProblem,
  assignedText,
  removeBody,
  removeTitle,
} from './assign-copy';
import { AssignDialog } from './AssignDialog';
import { AssignedList } from './AssignedList';
import type { AssignedView } from './load';
import type { AssignedRow } from './model';
import * as S from './styles';
import { useUnassign, type Unassign } from './useUnassign';

const NO_ROWS: readonly AssignedRow[] = [];

function RemoveQuestion({ unassign }: { unassign: Unassign }): JSX.Element {
  const name = useLast(unassign.asking?.name);
  return (
    <ConfirmDialog
      open={unassign.asking !== null}
      onClose={unassign.cancel}
      onConfirm={() => void unassign.remove()}
      title={removeTitle(name)}
      message={removeBody(name)}
      confirmLabel={C.remove}
      tone="danger"
      loading={unassign.busy}
    />
  );
}

interface RowDueProps {
  courseId: string;
  row: AssignedRow;
  say: (text: string) => void;
  onClose: () => void;
}

const RowDue = ({ courseId, row, say, onClose }: RowDueProps): JSX.Element => (
  <ChangeDue
    withDays
    name={row.name}
    due={row.due}
    send={(due, was) => changeRuleDueAction(courseId, row.id, due, was)}
    onSaved={() => {
      say(dueChanged(row.name));
      onClose();
    }}
    onClose={onClose}
  />
);

interface HeadProps {
  titleId: string;
  onAssign?: () => void;
}

const Head = ({ titleId, onAssign }: HeadProps): JSX.Element => (
  <S.Head>
    <div>
      <S.Title id={titleId}>{C.title}</S.Title>
      <S.Text>{C.intro}</S.Text>
    </div>
    {onAssign ? (
      <Button variant="secondary" onClick={onAssign}>
        {C.open}
      </Button>
    ) : null}
  </S.Head>
);

interface AssignedProps {
  courseId: string;
  view: Exclude<AssignedView, { kind: 'missing' }>;
  /** Finding a group or team needs one more permission than taking the course away. */
  canAssign: boolean;
}

function Assigned({ courseId, view, canAssign }: AssignedProps): JSX.Element {
  const rows = view.kind === 'assigned' ? view.rows : NO_ROWS;
  const unassign = useUnassign(courseId, rows);
  const [open, setOpen] = useState<'assign' | AssignedRow | null>(null);
  const close = (): void => setOpen(null);
  const titleId = useId();
  // As the list has it now, or else as it was when this was opened.
  const dating = open === 'assign' ? null : (rows.find(({ id }) => id === open?.id) ?? open);
  const assigned = (name: string, created: boolean): void => {
    close();
    unassign.say(assignedText(name, created));
  };
  return (
    <S.Section role="region" aria-labelledby={titleId}>
      <Head titleId={titleId} onAssign={canAssign ? () => setOpen('assign') : undefined} />
      <S.Messages>
        <ChangeMessage message={unassign.message} />
      </S.Messages>
      {view.kind === 'problem' ? (
        <SectionProblem text={assignedProblem(view.problem)} />
      ) : (
        <S.Frame>
          <AssignedList
            rows={view.rows}
            more={view.more}
            unassign={unassign}
            onChangeDue={setOpen}
          />
        </S.Frame>
      )}
      {open === 'assign' ? (
        <AssignDialog courseId={courseId} onAssigned={assigned} onClose={close} />
      ) : null}
      {dating ? (
        <RowDue courseId={courseId} row={dating} say={unassign.say} onClose={close} />
      ) : null}
      <RemoveQuestion unassign={unassign} />
    </S.Section>
  );
}

export interface AssignedSectionProps extends Omit<AssignedProps, 'view'> {
  /** Nothing shows without it: this person may not see it, or the course is gone. */
  view: AssignedView | null | undefined;
}

/** The groups and teams that get the course, with adding one and taking one away. */
export function AssignedSection({ view, ...rest }: AssignedSectionProps): JSX.Element | null {
  return view && view.kind !== 'missing' ? <Assigned {...rest} view={view} /> : null;
}
