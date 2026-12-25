'use client';

import { useEffect, useRef, useState, type JSX } from 'react';
import { COUNT_FRAME } from '../_site/count-frame';
import { useIsClient } from '../_ui/useIsClient';
import type { SignUpForm } from './useSignUp';

/** Long enough to send what is left. An email with a code takes longer to arrive. */
const LAST_MS = 1500;

/** Count only the public sign-up form and the first successful code request. */
export function CountVisit({ step, busy }: Pick<SignUpForm, 'step' | 'busy'>): JSX.Element | null {
  const frame = useRef<HTMLIFrameElement>(null);
  const sending = useRef(false);
  const [done, setDone] = useState(step !== 'details');
  const isClient = useIsClient();
  // The frame has no origin of its own, so there is none to name here.
  const tell = (what: object) => frame.current?.contentWindow?.postMessage(what, '*');
  useEffect(() => {
    if (step === 'details') {
      sending.current = busy === 'send';
      return;
    }
    // A reload can also lead here. Then nothing was sent just now.
    const began = sending.current;
    sending.current = false;
    if (began) {
      tell({ event: 'sign_up_started' });
    }
    const timer = setTimeout(() => setDone(true), began ? LAST_MS : 0);
    return () => clearTimeout(timer);
  }, [step, busy]);
  return isClient && !done ? (
    <iframe
      ref={frame}
      referrerPolicy="no-referrer"
      src={COUNT_FRAME}
      sandbox="allow-scripts"
      hidden
      title="Visits"
      onLoad={() => tell({ visit: '/sign-up' })}
    />
  ) : null;
}
