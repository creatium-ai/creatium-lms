'use client';

import { Button } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useState, useTransition, type JSX } from 'react';
import { turnMine, type Answer } from './actions';
import styles from './messages.module.css';
import { FAILED } from './words';

/** Turns messages off, or on again, for the person alone. */
export function MineSwitch({ off }: { off: boolean }): JSX.Element {
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const turn = () =>
    start(async () => {
      const answer = await turnMine(off).catch((): Answer => 'failed');
      setFailed(answer !== 'done');
      if (answer === 'done') {
        router.refresh();
      }
    });
  return (
    <div className={styles.foot}>
      <span className={styles.soft}>
        {off
          ? 'Messages are off for you. Nobody can write to you.'
          : 'You can turn messages off. Nobody can write to you then.'}
      </span>
      <Button variant="secondary" size="sm" loading={pending} onClick={turn}>
        {off ? 'Turn on' : 'Turn off'}
      </Button>
      {failed ? <p role="alert">{FAILED}</p> : null}
    </div>
  );
}
