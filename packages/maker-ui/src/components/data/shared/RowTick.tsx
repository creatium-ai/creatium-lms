import { useId } from 'react';
import type { JSX } from 'react';
import { Checkbox } from '../../inputs/Checkbox';
import { SrOnly } from './SrOnly';

export interface RowTickProps {
  /** The checkbox's name, such as "Select Maya Ruiz". */
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Why this row cannot be ticked. It is read with the box and shown on hover. */
  unavailable?: string;
}

/** The tick of one row, in a `Table` or a `RowList`. */
export function RowTick({ label, checked, onChange, unavailable }: RowTickProps): JSX.Element {
  const reason = useId();
  const off = unavailable !== undefined;
  return (
    <span title={unavailable}>
      <Checkbox
        aria-label={label}
        aria-describedby={off ? reason : undefined}
        checked={checked && !off}
        disabled={off}
        onChange={onChange}
      />
      {off ? <SrOnly id={reason}>{unavailable}</SrOnly> : null}
    </span>
  );
}
