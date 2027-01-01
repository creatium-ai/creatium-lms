import { ChevronRightIcon } from '@open-lms/maker-ui';
import { useId, useState, type JSX, type ReactNode } from 'react';
import { SetPanelOpen } from '../_shared/reveal-panel';
import styles from './disclosure.module.css';

interface Props {
  label: string;
  count?: number;
  initiallyOpen?: boolean;
  inline?: boolean;
  /** The card inside begins with the same words: under the row they are only read out. */
  titled?: boolean;
  children: ReactNode;
}

/** The panel stays mounted, including drafts and one-time links. */
export function Disclosure({
  label,
  count,
  initiallyOpen = false,
  inline,
  titled,
  children,
}: Props): JSX.Element {
  const [open, setOpen] = useState(initiallyOpen);
  const id = useId();
  return (
    <div className={`${styles.row} ${titled ? styles.titled : ''}`}>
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
      <div key="panel" id={id} hidden={!inline && !open}>
        <SetPanelOpen value={setOpen}>{children}</SetPanelOpen>
      </div>
    </div>
  );
}
