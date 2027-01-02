import type { TableSelection } from '@open-lms/maker-ui';
import { useState } from 'react';
import { DATES_COPY } from './dates-copy';
import type { LearnerRow } from './model';

export type Eligible = LearnerRow & { own: NonNullable<LearnerRow['own']> };
const eligible = (row: LearnerRow): row is Eligible => !row.removed && !!row.own;

export function useDateSelection(rows: LearnerRow[]) {
  const [picked, setPicked] = useState<Eligible[]>([]);
  const available = rows.filter(eligible);
  // Keep the date seen at selection, even if the list refreshes before Save.
  const chosen = picked.filter((one) => available.some((row) => row.key === one.key));
  // A returning learner needs a new choice, even if the enrollment ID is reused.
  if (chosen.length < picked.length) {
    setPicked(chosen);
  }
  const selection: TableSelection = {
    selected: chosen.map(({ key }) => key),
    unavailable: (key) => {
      const row = rows.find((one) => one.key === key);
      if (row?.removed) {
        return 'This learner was removed.';
      }
      return row?.own ? undefined : DATES_COPY.dueElsewhere;
    },
    onChange: (keys) =>
      setPicked(
        available
          .filter((row) => keys.includes(row.key))
          .map((row) => chosen.find((one) => one.key === row.key) ?? row),
      ),
  };
  return { selection: available.length ? selection : undefined, chosen, setPicked };
}
