'use client';

import { CALENDAR_IMPORT_LIMITS } from '@open-lms/contracts';
import { Button, Dialog, FileDrop, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { Soft } from '../../settings/people-fields/_screen/styles';
import { Said, Stack } from '../../settings/sign-in/_screen/styles';
import type { Changes } from '../../settings/sign-in/_screen/useChanges';
import * as C from './copy';
import { Preview, Summary } from './Preview';
import { useCalendarImport, type CalendarImportRun } from './useCalendarImport';

const ACCEPT = '.ics,text/calendar';

const Choosing = ({ busy, choose }: CalendarImportRun): JSX.Element =>
  busy ? (
    <Soft role="status">{C.CHECKING}</Soft>
  ) : (
    <FileDrop
      label={C.FILE_LABEL}
      hint={C.FILE_HINT}
      dropText={C.DROP_HERE}
      buttonLabel={C.CHOOSE_FILE}
      accept={ACCEPT}
      maxBytes={CALENDAR_IMPORT_LIMITS.bytes}
      messages={{ type: () => C.NOT_ICS, size: () => C.TOO_BIG }}
      value={null}
      onChange={(file) => (file ? void choose(file) : undefined)}
    />
  );

interface ActionsProps {
  run: CalendarImportRun;
  onClose: () => void;
}

function Actions({ run, onClose }: ActionsProps): JSX.Element {
  const { busy, seen, again, save } = run;
  const hasChanges = (seen?.check.items.length ?? 0) > 0;
  return (
    <>
      <Button variant="tertiary" disabled={busy === 'importing'} onClick={onClose}>
        {seen && !hasChanges ? C.CLOSE : C.CANCEL}
      </Button>
      {seen ? (
        <Button variant="secondary" disabled={busy !== null} onClick={again}>
          {C.OTHER_FILE}
        </Button>
      ) : null}
      {hasChanges ? (
        <Button loading={busy === 'importing'} busyLabel={C.IMPORTING} onClick={() => void save()}>
          {C.IMPORT}
        </Button>
      ) : null}
    </>
  );
}

/** Takes the events of a calendar file, after showing what would change. */
export function ImportDialog({ changes, onClose }: { changes: Changes; onClose: () => void }) {
  const run = useCalendarImport(changes, onClose);
  const { busy, problem, seen, form } = run;
  const top = useRef<HTMLDivElement>(null);
  const isFirst = useRef(true);
  // What was pressed is gone by now, so the focus goes to what came in its place.
  useEffect(() => {
    if (!isFirst.current || seen !== null || problem !== null) {
      top.current?.focus();
    }
    isFirst.current = false;
  }, [seen, problem]);
  return (
    <Dialog
      open
      dividers
      size="form"
      title={C.TITLE}
      busy={busy === 'importing'}
      onClose={onClose}
      actions={<Actions run={run} onClose={onClose} />}
    >
      <Stack>
        <Said ref={top} tabIndex={-1}>
          {problem ? (
            <Notice tone="warning" role="alert">
              {problem}
            </Notice>
          ) : null}
          {seen ? <Summary seen={seen} /> : null}
        </Said>
        {seen ? <Preview seen={seen} form={form} /> : <Choosing {...run} />}
      </Stack>
    </Dialog>
  );
}
