import { ChevronRightIcon } from '@open-lms/maker-ui';
import { useId, useState, type JSX, type ReactNode } from 'react';
import { SetPanelOpen } from '../_shared/reveal-panel';
import styles from './disclosure.module.css';

interface Props {
  label: string;
  count?: number;
  initiallyOpen?: boolean;
  inline?: boolean;
  /** The panel has a heading with the same words. Under the row of a phone it is left out. */
  repeats?: boolean;
  children: ReactNode;
}

/** The panel stays mounted, including drafts and one-time links. */
export function Disclosure({
  label,
  count,
  initiallyOpen = false,
  inline,
  repeats,
  children,
}: Props): JSX.Element {
  const [open, setOpen] = useState(initiallyOpen);
  const id = useId();
  return (
    <div className={styles.row}>
      {!inline && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          {label}
          {count !== undefined && <span>{count}</span>}
          <ChevronRightIcon size={16} />
        </button>
      )}
      <div key="panel" id={id} hidden={!inline && !open} data-repeats={repeats || undefined}>
        <SetPanelOpen value={setOpen}>{children}</SetPanelOpen>
      </div>
    </div>
  );
}
