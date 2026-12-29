import type { JSX, Ref } from 'react';
import { useLook } from './look';
import styles from './calendar-link.module.css';

interface PressProps {
  label: string;
  busy?: boolean;
  solid?: boolean;
  onPress: () => void;
  ref?: Ref<HTMLButtonElement>;
}

/** A button that keeps the keyboard's place while it waits, which a disabled one would lose. */
export function Press({ label, busy = false, solid, onPress, ref }: PressProps): JSX.Element {
  const { ui } = useLook();
  return (
    <button
      ref={ref}
      type="button"
      className={`${ui.button} ${styles.press}`}
      data-solid={solid || undefined}
      aria-disabled={busy || undefined}
      onClick={() => (busy ? undefined : onPress())}
    >
      {label}
    </button>
  );
}
