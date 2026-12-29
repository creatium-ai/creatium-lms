'use client';

import type { JSX } from 'react';
import { DisconnectGoogle } from '../../../_google/DisconnectGoogle';
import { GOOGLE_COPY as C, useGoogleLink } from '../../../_google/use-google-link';
import { GoogleMark } from '../../../admin/_entry/GoogleMark';
import { useLook } from './look';

const TITLE = 'Sign-in';

function DisconnectButton({ onClick }: { onClick: () => void }): JSX.Element {
  const { settings, ui } = useLook();
  return (
    <button
      type="button"
      className={`${ui.button} ${settings.quiet} ${settings.action}`}
      aria-label={C.disconnectLabel}
      onClick={onClick}
    >
      {C.disconnect}
    </button>
  );
}

/** Shows that Google opens this account, and ends that. Only there while it does. */
export function GoogleSignIn({ since }: { since?: string }): JSX.Element | null {
  const { myLms: styles, connectors, settings, ui } = useLook();
  const link = useGoogleLink(since);
  // Keep the confirmation and keyboard focus after the settings data refreshes.
  if (!since && link.connected) {
    return null;
  }
  const words = link.connected ? C.connected : C.notConnected;
  return (
    <section className={styles.panel} aria-label={TITLE}>
      <div className={styles.head}>
        <h2>{TITLE}</h2>
      </div>
      <ul className={connectors.list}>
        <li className={connectors.row}>
          <span className={settings.logo} aria-hidden="true">
            <GoogleMark />
          </span>
          <span className={ui.text}>
            <b>{C.name}</b>
            <span ref={link.status} role="status" tabIndex={-1}>
              {link.unanswered ? null : words}
            </span>
          </span>
          {link.connected ? <DisconnectButton onClick={link.ask} /> : null}
        </li>
      </ul>
      <p role="alert" className={settings.note}>
        {link.message}
      </p>
      <DisconnectGoogle link={link} />
    </section>
  );
}
