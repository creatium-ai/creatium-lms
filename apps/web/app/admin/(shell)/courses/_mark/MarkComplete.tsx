'use client';

import { MAX_MARK_REASON } from '@open-lms/contracts';
import { Button, Dialog, Notice, TextField } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { Stack } from '../_assigned/styles';
import { MARK_COPY as C, markTitle } from './mark-copy';
import { checkMark, dayOf, type MarkDraft } from './model';
import { useSaveMark, type SaveMarkProps } from './useSaveMark';

export interface MarkCompleteProps extends SaveMarkProps {
  onClose: () => void;
}

function useMark(props: MarkCompleteProps) {
  const [draft, change] = useState<MarkDraft>(() => ({ day: dayOf(new Date()), reason: '' }));
  const [tried, setTried] = useState(false);
  const { saving, problem, save: send } = useSaveMark(props);
  const { mark, wrong } = checkMark(draft);
  const save = async (): Promise<void> => {
    setTried(true);
    if (mark !== null && !saving) {
      await send(mark);
    }
  };
  const shown = { day: tried && wrong.day, reason: tried && wrong.reason };
  return { draft, change, wrong: shown, saving, problem, save };
}

type MarkForm = ReturnType<typeof useMark>;

const Fields = ({ draft, change, wrong, saving }: MarkForm): JSX.Element => (
  <>
    <TextField
      type="date"
      label={C.day}
      value={draft.day}
      min="2000-01-01"
      max={dayOf(new Date())}
      disabled={saving}
      error={wrong.day ? C.dayWrong : undefined}
      onChange={(event) => change({ ...draft, day: event.target.value })}
    />
    <TextField
      label={C.reason}
      hint={C.reasonHint}
      placeholder={C.reasonExample}
      value={draft.reason}
      maxLength={MAX_MARK_REASON}
      autoComplete="off"
      disabled={saving}
      error={wrong.reason ? C.reasonWrong : undefined}
      onChange={(event) => change({ ...draft, reason: event.target.value })}
    />
  </>
);

/** Says that a person has completed the course: on which day, and why. */
export function MarkComplete(props: MarkCompleteProps): JSX.Element {
  const { name, onClose } = props;
  const form = useMark(props);
  const { saving, problem, save } = form;
  return (
    <Dialog
      open
      title={markTitle(name)}
      busy={saving}
      onClose={onClose}
      actions={
        <>
          <Button variant="tertiary" disabled={saving} onClick={onClose}>
            {C.cancel}
          </Button>
          <Button loading={saving} busyLabel={C.marking} onClick={() => void save()}>
            {C.mark}
          </Button>
        </>
      }
    >
      <Stack>
        <Fields {...form} />
        <div role="alert">{problem ? <Notice tone="warning">{problem}</Notice> : null}</div>
      </Stack>
    </Dialog>
  );
}
