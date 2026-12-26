'use client';

import { styled } from '@mui/material/styles';
import type { JSX } from 'react';
import { DateDialog } from '../_due/DateDialog';
import { DUE_COPY, dueTitle } from '../_due/due-copy';
import { DueField } from '../_due/DueField';
import { accessTitle, DATES_COPY as C, datesTitle } from './dates-copy';
import { EndField } from './EndField';
import { useDates, type DatesAsked } from './useDates';

export interface ChangeDatesProps extends DatesAsked {
  name: string;
  note?: string;
}

const DUE_WRONG = { past: DUE_COPY.dateWrong, after_end: C.afterEnd };
const END_WRONG = { past: C.endWrong, before_due: C.beforeDue };

function titleOf({ name, due, endsAt }: ChangeDatesProps): string {
  if (due === undefined) {
    return accessTitle(name);
  }
  return endsAt === undefined ? dueTitle(name) : datesTitle(name);
}

/** Both days are as wide as the dialog, whatever hint or error stands under one of them. */
const SameWidth = styled('div')({
  display: 'contents',
  '& div:has(> [data-field-frame] > input[type="date"])': { width: '100%' },
});

/** The due date and the day access ends of one person, in one dialog. */
export function ChangeDates(props: ChangeDatesProps): JSX.Element {
  const { note, due, endsAt, onClose } = props;
  const { form, change, wrong, saving, problem, save } = useDates(props);
  const dueError = wrong?.due && DUE_WRONG[wrong.due];
  return (
    <DateDialog
      title={titleOf(props)}
      note={due === undefined ? C.dueElsewhere : note}
      saving={saving}
      problem={problem}
      onSave={() => void save()}
      onClose={onClose}
    >
      <SameWidth>
        {due === undefined ? null : (
          <DueField
            due={{ draft: form.due, wrong: false, change: (draft) => change({ due: draft }) }}
            error={dueError}
            disabled={saving}
          />
        )}
        {endsAt === undefined ? null : (
          <EndField
            draft={form.end}
            error={wrong?.end && END_WRONG[wrong.end]}
            disabled={saving}
            onChange={(end) => change({ end })}
          />
        )}
      </SameWidth>
    </DateDialog>
  );
}
