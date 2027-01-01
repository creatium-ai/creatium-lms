'use client';

import { Button, ChevronDownIcon, Menu, type MenuEntry } from '@open-lms/maker-ui';
import { useEffect, useRef, useState, type JSX, type Ref } from 'react';
import { pageLms } from '../../../../_lms/page-lms';
import { LMS_PARAM } from '../../../../_lms/page-param';
import { LEARNER_STATUSES } from '../../courses/_learners/learner-filter';
import { STATUS_WORDS } from '../../courses/_learners/learners-copy';
import { EXPORT_PATH, type Counted } from './address';
import * as C from './copy';
import type { PeopleFile } from './usePeopleFile';

type TotalsFormProps = Counted & { ref: Ref<HTMLFormElement>; onSubmit: () => void };

// A form, so the browser itself saves the file and the page stays as it is.
function TotalsForm({ days, team, ref, onSubmit }: TotalsFormProps): JSX.Element {
  const [lms, setLms] = useState<string | null>(null);
  useEffect(() => setLms(pageLms()), []);
  return (
    <form ref={ref} action={EXPORT_PATH} method="get" onSubmit={onSubmit} hidden>
      <input type="hidden" name="days" value={days} />
      {lms === null ? null : <input type="hidden" name={LMS_PARAM} value={lms} />}
      {team === null ? null : <input type="hidden" name="team" value={team} />}
    </form>
  );
}

export interface ExportMenuProps {
  counted: Counted;
  people: PeopleFile;
  onTotalsSubmit: () => void;
}

/** The files of the page: its numbers over the period, or the people behind them as they stand. */
export function ExportMenu({ counted, people, onTotalsSubmit }: ExportMenuProps): JSX.Element {
  const totals = useRef<HTMLFormElement>(null);
  const { whom, busy, save } = people;
  const items: MenuEntry[] = [
    {
      id: 'totals',
      label: C.totalsOf(counted.days),
      onSelect: () => totals.current?.requestSubmit(),
    },
    { kind: 'heading', id: 'people', label: C.peopleOf(whom) },
    ...LEARNER_STATUSES.map((status) => ({
      id: status,
      label: STATUS_WORDS[status],
      onSelect: () => save(status),
    })),
  ];
  return (
    <>
      <TotalsForm ref={totals} {...counted} onSubmit={onTotalsSubmit} />
      <Menu
        label={C.EXPORT}
        items={items}
        renderTrigger={(trigger) => (
          <Button
            {...trigger}
            variant="secondary"
            loading={busy}
            busyLabel={C.EXPORTING}
            // A busy button takes no click, and the arrow keys open the menu too.
            onKeyDown={busy ? undefined : trigger.onKeyDown}
            endIcon={<ChevronDownIcon size={16} />}
          >
            {C.EXPORT}
          </Button>
        )}
      />
    </>
  );
}
