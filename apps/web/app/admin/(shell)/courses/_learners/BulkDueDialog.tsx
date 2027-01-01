'use client';

import type { BulkDueCheck, OwnDueDate } from '@open-lms/contracts';
import { Button, Dialog, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX, type RefObject } from 'react';
import { DueField } from '../_due/DueField';
import { DUE_COPY } from '../_due/due-copy';
import * as S from '../_enrol/styles';
import {
  applyLabel,
  BULK_COPY as C,
  changesText,
  earlierText,
  leftLines,
  selected,
} from './bulk-due-copy';
import { useBulkDue, type BulkDueProps } from './useBulkDue';

interface CountsProps {
  due: OwnDueDate;
  check: BulkDueCheck;
}

/** How many people it changes, and who keeps their date. Takes focus, as the fields are gone. */
function Counts({ due, check }: CountsProps): JSX.Element {
  const summary = useRef<HTMLParagraphElement>(null);
  useEffect(() => summary.current?.focus(), [check]);
  const left = leftLines(check.left);
  const { changes, keepEarlier } = check;
  const earlier = earlierText(changes, keepEarlier, due);
  return (
    <>
      <S.Summary ref={summary} tabIndex={-1}>
        {changes === 0 ? C.nobody : changesText(changes, keepEarlier, due)}
      </S.Summary>
      {earlier ? <S.Text>{earlier}</S.Text> : null}
      {left.length > 0 ? (
        <>
          <S.Text>{C.leaves}</S.Text>
          <S.Reasons aria-label={C.leaves}>
            {left.map(({ why, text }) => (
              <li key={why}>{text}</li>
            ))}
          </S.Reasons>
        </>
      ) : null}
    </>
  );
}

type Form = ReturnType<typeof useBulkDue>;

function Actions({ form, onClose }: { form: Form; onClose: () => void }): JSX.Element {
  const { checked, busy } = form;
  if (!checked) {
    return (
      <>
        <Button variant="tertiary" disabled={busy} onClick={onClose}>
          {DUE_COPY.cancel}
        </Button>
        <Button loading={busy} busyLabel={C.checking} onClick={() => void form.next()}>
          {C.next}
        </Button>
      </>
    );
  }
  const { changes } = checked.check;
  return (
    <>
      <Button variant="tertiary" disabled={busy} onClick={form.back}>
        {C.back}
      </Button>
      {changes === 0 ? (
        <Button onClick={onClose}>Close</Button>
      ) : (
        <Button loading={busy} busyLabel={DUE_COPY.saving} onClick={() => void form.apply()}>
          {applyLabel(changes, checked.due)}
        </Button>
      )}
    </>
  );
}

interface DialogProps extends BulkDueProps {
  onClose: () => void;
  /** Where focus goes once the row of buttons under the list is gone. */
  listRef: RefObject<HTMLDivElement | null>;
}

const whoText = (who: BulkDueProps['who']): string =>
  'people' in who ? selected(who.people.length) : C.all;

/** Another due date, or none, for many people: what it would do is said before it is done. */
export function BulkDueDialog({ onClose, listRef, ...props }: DialogProps): JSX.Element {
  const form = useBulkDue(props);
  const { draft, change, wrong, busy, checked, problem } = form;
  return (
    <Dialog
      open
      title={C.change}
      busy={busy}
      onClose={onClose}
      actions={<Actions form={form} onClose={onClose} />}
      returnFocus={listRef}
    >
      <S.Stack>
        <div role="alert">{problem ? <Notice tone="warning">{problem}</Notice> : null}</div>
        {checked ? (
          <Counts {...checked} />
        ) : (
          <>
            <S.Text>{whoText(props.who)}</S.Text>
            <DueField disabled={busy} due={{ draft, change, wrong }} />
          </>
        )}
      </S.Stack>
    </Dialog>
  );
}
