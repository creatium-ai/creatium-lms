'use client';

import { Switch } from '@open-lms/maker-ui';
import { useState } from 'react';
import { changeVisibility, readVisibility } from './save';
import s from './desktop.module.css';
import controls from './controls.module.css';

type Status = 'ready' | 'busy' | 'failed' | 'unknown';

function useVisibility(initial: boolean) {
  const [on, setOn] = useState(initial);
  const [status, setStatus] = useState<Status>('ready');

  async function check() {
    setStatus('busy');
    const saved = await readVisibility().catch(() => null);
    if (saved === null) {
      setStatus('unknown');
      return;
    }
    setOn(saved);
    setStatus(saved === on ? 'failed' : 'ready');
  }

  async function change() {
    setStatus('busy');
    const ok = await changeVisibility(!on).catch(() => null);
    if (ok === null) {
      return check();
    }
    if (ok) {
      setOn(!on);
    }
    setStatus(ok ? 'ready' : 'failed');
  }

  return { on, status, change, check };
}

export function Visibility({ initial }: { initial: boolean }) {
  const { on, status, change, check } = useVisibility(initial);
  return (
    <div className={s.admin}>
      <div>
        <span>Show to learners</span>
        <small id="desktop-help">They’ll find it in Settings under their name.</small>
        {status === 'failed' ? <small role="alert">Couldn’t save. Try again.</small> : null}
        {status === 'unknown' ? (
          <small role="alert">
            Couldn’t confirm the setting.{' '}
            <button className={controls.retry} type="button" onClick={check}>
              Try again
            </button>
          </small>
        ) : null}
      </div>
      <Switch
        aria-label="Show to learners"
        aria-describedby="desktop-help"
        checked={on}
        disabled={status === 'busy' || status === 'unknown'}
        onChange={change}
      />
    </div>
  );
}
