'use client';

import type { JSX } from 'react';
import { DisconnectGoogle } from '../../../_google/DisconnectGoogle';
import { GOOGLE_COPY as C, useGoogleLink } from '../../../_google/use-google-link';
import { GoogleMark } from '../../../admin/_entry/GoogleMark';
import { useLook } from './look';

const TITLE = 'Sign-in';

/** Shows that Google opens this account, and ends that. Only there while it does. */
export function GoogleSignIn(): JSX.Element {
  const { myLms: styles, connectors, settings, ui } = useLook();
  const link = useGoogleLink();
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
            <span role="status">{link.connected ? C.connected : C.notConnected}</span>
          </span>
          {link.connected ? (
            <button
              type="button"
              className={`${ui.button} ${settings.quiet} ${settings.action}`}
              aria-label={C.disconnectLabel}
              onClick={link.ask}
            >
              {C.disconnect}
            </button>
          ) : null}
        </li>
      </ul>
      <p role="alert" className={settings.note}>
        {link.failed ? C.failed : null}
      </p>
      <DisconnectGoogle link={link} />
    </section>
  );
}
