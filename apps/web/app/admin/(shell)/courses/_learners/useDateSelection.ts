import type { TableSelection } from '@open-lms/maker-ui';
import { useState } from 'react';
import type { LearnerRow } from './model';

/** Still the same choice: what can be changed for them is what could be when they were chosen. */
const isSame = (row: LearnerRow, one: LearnerRow): boolean =>
  row.key === one.key && Boolean(row.own) === Boolean(one.own);

/** Still the same choice: what can be changed for them is what could be when they were chosen. */
const isSame = (row: LearnerRow, one: LearnerRow): boolean =>
  row.key === one.key && Boolean(row.own) === Boolean(one.own);

/** The people of this page to change together. Someone who was removed is not one of them. */
export function useDateSelection(rows: LearnerRow[]) {
  const [picked, setPicked] = useState<LearnerRow[]>([]);
  const available = rows.filter(({ removed }) => !removed);
  // Keep the date seen at selection, even if the list refreshes before Save.
  const chosen = picked.filter((one) => available.some((row) => isSame(row, one)));
  // Who comes back, or got their due date from a rule meanwhile, needs a new choice.
  if (chosen.length < picked.length) {
    setPicked(chosen);
  }
  const selection: TableSelection = {
    selected: chosen.map(({ key }) => key),
    unavailable: (key) =>
      rows.find((one) => one.key === key)?.removed ? 'This learner was removed.' : undefined,
    onChange: (keys) =>
      setPicked(
        available
          .filter((row) => keys.includes(row.key))
          .map((row) => chosen.find((one) => one.key === row.key) ?? row),
      ),
  };
  return {
    selection: available.length ? selection : undefined,
    chosen,
    /** Whether the due date of any of them is their own, and can be changed here. */
    hasDates: chosen.some(({ own }) => own),
    setPicked,
  };
}
