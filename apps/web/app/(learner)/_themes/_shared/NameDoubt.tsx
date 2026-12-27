import { useRef, type JSX } from 'react';
import { LookAgain } from './LookAgain';
import { NAME_COPY } from './own-name-copy';
import { useLook } from './look';
import type { OwnName } from './use-own-name';

/** Under a name that may be an old one, for who left the field while nobody knew. */
export function NameDoubt({ own }: { own: OwnName }): JSX.Element {
  const { person: styles } = useLook();
  const { maybe, looking, lookAgain } = own;
  const box = useRef<HTMLDivElement>(null);
  const again = async (): Promise<void> => {
    if (await lookAgain()) {
      // The button is gone then, and the focus was on it.
      box.current?.focus();
    }
  };
  return (
    <div ref={box} tabIndex={-1}>
      {maybe === null ? null : (
        <>
          <p role="alert" className={styles.problem}>
            {looking ? null : NAME_COPY.maybe(maybe)}
          </p>
          <LookAgain busy={looking} onLook={() => void again()} />
        </>
      )}
    </div>
  );
}
