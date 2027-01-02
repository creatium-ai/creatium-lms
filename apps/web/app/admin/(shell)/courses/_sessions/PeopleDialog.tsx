'use client';

import type { SessionDate } from '@open-lms/contracts';
import { Button, ConfirmDialog, Dialog, Notice } from '@open-lms/maker-ui';
import { useState, type JSX, type ReactNode } from 'react';
import { RoomDoor } from '../../../../_ui/RoomDoor';
import { SessionTime } from '../../../../_ui/SessionTime';
import { cancelDate, joinRoom } from './actions';
import { countText, SESSIONS_COPY as C } from './copy';
import { PeopleList } from './PeopleList';
import * as S from './styles';
import { whyNot } from './useDate';
import { usePeople } from './usePeople';

interface PeopleDialogProps {
  courseId: string;
  lesson: string;
  date: SessionDate;
  /** The date is still to come and the reader may plan it. */
  canPlan: boolean;
  /** The date is in the meeting room, and the reader may lead it. */
  canJoin: boolean;
  onChange: () => void;
  onClose: () => void;
}

/** Asks first, because everyone on the date is told. */
function Cancel({ courseId, date, onClose }: PeopleDialogProps): JSX.Element {
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const cancel = async (): Promise<void> => {
    setSaving(true);
    setProblem(null);
    const unsure = { kind: 'unreachable' } as const;
    const outcome = await cancelDate({ courseId, dateId: date.id }).catch(() => unsure);
    if (outcome.kind === 'saved') {
      onClose();
      return;
    }
    setSaving(false);
    setProblem(whyNot(outcome));
  };
  return (
    <>
      <Button variant="tertiary" onClick={() => setAsking(true)}>
        {C.cancelDate}
      </Button>
      <ConfirmDialog
        open={asking}
        tone="danger"
        title={C.cancelTitle}
        message={problem ?? C.cancelText}
        confirmLabel={C.cancelDate}
        cancelLabel={C.keep}
        loading={saving}
        onClose={() => setAsking(false)}
        onConfirm={() => void cancel()}
      />
    </>
  );
}

type FrameProps = PeopleDialogProps & { busy: boolean; children: ReactNode };

/** One date: what is known of its people, and changing or canceling it. */
function Frame({ busy, children, ...props }: FrameProps): JSX.Element {
  const { courseId, lesson, date, canPlan, canJoin, onChange, onClose } = props;
  const join = () => joinRoom({ courseId, dateId: date.id });
  return (
    <Dialog
      open
      dividers
      size="form"
      title={lesson}
      description={<SessionTime startsAt={date.startsAt} endsAt={date.endsAt} />}
      busy={busy}
      onClose={onClose}
      actions={
        canPlan ? (
          <>
            <Cancel {...props} />
            <Button variant="secondary" onClick={onChange}>
              {C.change}
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            {C.close}
          </Button>
        )
      }
    >
      <S.Stack>
        {canJoin ? (
          <S.Door>
            <RoomDoor date={date} ask={join} />
          </S.Door>
        ) : null}
        {children}
      </S.Stack>
    </Dialog>
  );
}

/** Who is on a date and who was there. */
export function PeopleDialog(props: PeopleDialogProps): JSX.Element {
  const { courseId, date } = props;
  const people = usePeople({ courseId, dateId: date.id });
  const { problem, marking } = people;
  return (
    <Frame {...props} busy={marking !== null}>
      <div role="alert">{problem ? <Notice tone="warning">{problem}</Notice> : null}</div>
      <PeopleList people={people} count={date.going + date.waiting} />
    </Frame>
  );
}

/** The same date for someone who plans it and may not see how its people are doing. */
export const NumbersDialog = (props: PeopleDialogProps): JSX.Element => (
  <Frame {...props} busy={false}>
    <S.Quiet>{countText(props.date)}</S.Quiet>
  </Frame>
);
