'use client';

import type { MySignIn } from '@open-lms/contracts';
import { useState, type JSX } from 'react';
import { DisconnectGoogle } from '../../../../_google/DisconnectGoogle';
import { GOOGLE_COPY as C, useGoogleLink } from '../../../../_google/use-google-link';
import { GoogleMark } from '../../../_entry/GoogleMark';
import { TouchButton } from '../../../_ui/TouchButton';
import { Setting } from './Setting';

/** Shows that Google opens this account, and ends that. Only there while it does. */
export function GoogleSetting({ google }: Pick<MySignIn, 'google'>): JSX.Element | null {
  const link = useGoogleLink();
  const [read, setRead] = useState(google);
  if (read !== google) {
    setRead(google);
    if (google && !link.connected) {
      link.close();
    }
  }
  // Once it is disconnected and the page was read again, what was said and the focus stay.
  if (!google && link.connected) {
    return null;
  }
  const words = link.connected ? C.connected : C.notConnected;
  return (
    <Setting
      icon={<GoogleMark />}
      name={C.name}
      state={
        <span ref={link.status} tabIndex={-1}>
          {link.failed ? C.failed : words}
        </span>
      }
      live
    >
      {link.connected ? (
        <TouchButton variant="secondary" aria-label={C.disconnectLabel} onClick={link.ask}>
          {C.disconnect}
        </TouchButton>
      ) : null}
      <DisconnectGoogle link={link} />
    </Setting>
  );
}
