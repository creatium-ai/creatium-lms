'use client';

import { Button, CopyButton } from '@open-lms/maker-ui';
import { useState } from 'react';
import { sendDesktopLink } from './send';
import s from './desktop.module.css';

export function Copy({
  text,
  label,
  primary = false,
}: {
  text: string;
  label: string;
  primary?: boolean;
}) {
  const [manual, set] = useState(false);
  return (
    <div className={s.copy}>
      <CopyButton
        variant={primary ? 'primary' : 'secondary'}
        size={primary ? 'lg' : 'md'}
        text={text}
        label={label}
        onError={() => set(true)}
        onCopied={() => set(false)}
      />
      {manual ? (
        <input
          aria-label={label}
          readOnly
          onFocus={(event) => event.currentTarget.select()}
          value={text}
        />
      ) : null}
    </div>
  );
}

export function Phone({ link, admin, email }: { link: string; admin: boolean; email: boolean }) {
  const [state, set] = useState<'idle' | 'sending' | 'sent' | 'limited' | 'failed'>('idle');
  const busy = state === 'sending';
  async function send() {
    if (busy) {
      return;
    }
    set('sending');
    try {
      set(await sendDesktopLink(admin));
    } catch {
      set('failed');
    }
  }
  const fallback = !email || state === 'failed' || state === 'limited';
  return (
    <div className={s.phone}>
      {state === 'sent' ? <strong role="status">Check your email for the link.</strong> : null}
      {state === 'limited' ? <p role="alert">Email limit reached. Copy the link instead.</p> : null}
      {state === 'failed' ? (
        <p role="alert">We couldn’t confirm delivery. Copy the link instead.</p>
      ) : null}
      {fallback ? <Copy text={link} label="Copy link" primary /> : null}
      {!fallback && state !== 'sent' ? (
        <Button size="lg" onClick={send} loading={busy} busyLabel="Sending…">
          Send me the link
        </Button>
      ) : null}
      <small>
        {email
          ? 'Open the link on your computer to download the app.'
          : 'Open this page on your computer'}
      </small>
    </div>
  );
}
