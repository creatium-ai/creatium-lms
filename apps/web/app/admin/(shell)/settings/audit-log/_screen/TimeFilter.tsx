'use client';

import { DateRangePicker, lastDays } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useIsClient } from '../../../../../_ui/useIsClient';
import * as C from '../_copy/screen';
import { toDays, toTimes } from '../_state/dates';

const WEEK = 7;
const MONTH = 30;
const PRESETS = [
  lastDays('1', C.TODAY, 1),
  lastDays('7', 'Last 7 days', WEEK),
  lastDays('30', 'Last 30 days', MONTH),
];

interface Range {
  /** Inclusive start and exclusive end, with an offset, as the API takes them. */
  from: string | null;
  to: string | null;
}

export interface TimeFilterProps extends Range {
  onChange: (range: Range) => void;
}

/** Whole days to narrow a log by. */
export function TimeFilter({ from, to, onChange }: TimeFilterProps): JSX.Element {
  // Which days a range covers depends on the reader's clock, which the server does not know.
  const isClient = useIsClient();
  return (
    <DateRangePicker
      label={C.TIME_LABEL}
      presets={PRESETS}
      allowAnyDate
      value={isClient ? toDays(from, to) : null}
      onChange={(days) => onChange(toTimes(days))}
      onClear={() => onChange({ from: null, to: null })}
    />
  );
}
