'use client';

import { useEffect } from 'react';
import { isTransient } from '../_client/learner-api';
import { saveMyTimeZone } from '../_client/time-zone';

/**
 * Says which time zone the person learns in, so that a certificate has the day it was for them. Once
 * when the pages open, and again when they come back to the tab in another zone.
 */
export function KeepTimeZone(): null {
  useEffect(() => {
    let told: string | undefined;
    const tell = async () => {
      const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
      if (document.visibilityState === 'hidden' || !timeZone || timeZone === told) {
        return;
      }
      told = timeZone;
      const saved = await saveMyTimeZone(timeZone);
      if (!saved.ok && isTransient(saved.failure) && told === timeZone) {
        told = undefined;
      }
    };
    const onChange = () => void tell();
    onChange();
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);
  return null;
}
