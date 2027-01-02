'use client';

import { Button, Dialog } from '@open-lms/maker-ui';
import { useRef, useState, type JSX, type RefObject } from 'react';
import { AssignDialog } from '../_assigned/AssignDialog';
import { FullNotice } from '../_joining/FullCourse';
import { ASSIGN_COPY, assignedText } from '../_assigned/assign-copy';
import { ChoosePeople } from './ChoosePeople';
import { ENROL_COPY as C, enrolLabel, enrolTitle, runningText } from './enrol-copy';
import { EnrolResult } from './EnrolResult';
import { canRetry, type Enrolled } from './rounds';
import * as S from './styles';
import { useEnrolment, type Enrolment } from './useEnrolment';

interface EnrolDialogProps {
  course: { id: string; title: string };
  enrolment: Enrolment;
  onClose: () => void;
  /** Leaves for the dialog that gives the course to a group or team. */
  onToGroup: () => void;
  /** The dialog can open with the page, and then nothing had the focus before. */
  returnFocus: RefObject<HTMLButtonElement | null>;
}

type ActionsProps = Pick<EnrolDialogProps, 'enrolment' | 'onClose'>;

function FinishedActions({
  results,
  enrolment,
  onClose,
}: ActionsProps & { results: readonly Enrolled[] }): JSX.Element {
  return (
    <>
      {results.some(canRetry) ? (
        <Button variant="secondary" onClick={() => void enrolment.retry(results)}>
          {C.retry}
        </Button>
      ) : null}
      <Button onClick={onClose}>{C.close}</Button>
    </>
  );
}

function Actions({ enrolment, onClose }: ActionsProps): JSX.Element {
  const { step, chosen, start } = enrolment;
  if (step.kind === 'finished') {
    return <FinishedActions results={step.results} enrolment={enrolment} onClose={onClose} />;
  }
  const running = step.kind === 'running';
  return (
    <>
      <Button variant="secondary" disabled={running} onClick={onClose}>
        {C.cancel}
      </Button>
      <Button loading={running} disabled={chosen.size === 0} onClick={() => void start()}>
        {enrolLabel(chosen.size)}
      </Button>
    </>
  );
}

function Body({ enrolment, onToGroup }: Pick<EnrolDialogProps, 'enrolment' | 'onToGroup'>) {
  const { step, chosen } = enrolment;
  if (step.kind === 'finished') {
    return <EnrolResult results={step.results} chosen={chosen} />;
  }
  const isRunning = step.kind === 'running';
  return (
    <>
      {isRunning ? <S.Text role="status">{runningText(step.done, step.total)}</S.Text> : null}
      {isRunning && step.isRetry ? null : (
        // Only hidden, so it is still as it was filled in when nothing could be sent.
        <div hidden={isRunning}>
          <S.Stack>
            <FullNotice />
            <S.ToGroup>
              <Button variant="tertiary" onClick={onToGroup}>
                {ASSIGN_COPY.fromEnrol}
              </Button>
            </S.ToGroup>
            <ChoosePeople enrolment={enrolment} />
          </S.Stack>
        </div>
      )}
    </>
  );
}

function EnrolDialog(props: EnrolDialogProps): JSX.Element {
  const { course, enrolment, onClose, onToGroup, returnFocus } = props;
  const { kind } = enrolment.step;
  return (
    <Dialog
      open
      size="lg"
      dividers
      title={enrolTitle(course.title)}
      description={kind === 'choosing' ? C.intro : undefined}
      busy={kind === 'running'}
      onClose={onClose}
      returnFocus={returnFocus}
      actions={<Actions enrolment={enrolment} onClose={onClose} />}
    >
      <Body enrolment={enrolment} onToGroup={onToGroup} />
    </Dialog>
  );
}

type Open = 'people' | 'group' | null;

export interface EnrolPeopleProps extends Pick<EnrolDialogProps, 'course'> {
  startOpen?: boolean;
  /** Told what came of assigning to a group or team, to say it on the page. */
  onSaid: (text: string) => void;
}

type FromPage = Pick<EnrolPeopleProps, 'course' | 'onSaid'> & Pick<EnrolDialogProps, 'returnFocus'>;

interface DialogsProps extends FromPage {
  open: Open;
  onOpen: (open: Open) => void;
  /** The dialog of people is done with, so who was ticked is too. */
  onDone: () => void;
}

/** The two dialogs. Who is ticked is held here, so it outlives a look at the groups and teams. */
function Dialogs(props: DialogsProps): JSX.Element | null {
  const { course, open, onOpen, onDone, onSaid, returnFocus } = props;
  const enrolment = useEnrolment(course.id);
  if (open === 'people') {
    return (
      <EnrolDialog
        course={course}
        enrolment={enrolment}
        returnFocus={returnFocus}
        onClose={onDone}
        onToGroup={() => onOpen('group')}
      />
    );
  }
  return open === 'group' ? (
    <AssignDialog
      courseId={course.id}
      returnFocus={returnFocus}
      onClose={() => onOpen(null)}
      onAssigned={({ audience }, created) => {
        onOpen(null);
        onSaid(assignedText(audience, created));
      }}
    />
  ) : null;
}

/** The way to enrol people in a course: a button and the dialogs it opens. */
export function EnrolPeople({ course, startOpen = false, onSaid }: EnrolPeopleProps): JSX.Element {
  const [open, setOpen] = useState<Open>(startOpen ? 'people' : null);
  const [round, setRound] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const done = (): void => {
    setOpen(null);
    setRound(round + 1);
  };
  return (
    <>
      <Button ref={button} onClick={() => setOpen('people')}>
        {C.open}
      </Button>
      <Dialogs
        key={round}
        course={course}
        open={open}
        onOpen={setOpen}
        onDone={done}
        onSaid={onSaid}
        returnFocus={button}
      />
    </>
  );
}
