'use client';

import type { JSX } from 'react';
import { LmsLogo } from '../../../_lms/LmsLogo';
import { MY_LMS_TITLE, OPEN_NOW, openLmsPath } from '../../../_lms/paths';
import { addressIfNeeded, runsText, type LmsRow } from '../../../_lms/row';
import { useLook } from './look';

/** The person's own LMSs. A press opens one, as a whole new page. Nothing here changes a role. */
export function MyLms({ items }: { items: readonly LmsRow[] }): JSX.Element {
  const { myLms: styles } = useLook();
  const runs = runsText(items);
  return (
    <section className={styles.panel} aria-label={MY_LMS_TITLE}>
      <div className={styles.head}>
        <h2>{MY_LMS_TITLE}</h2>
        {runs === null ? null : <span>{runs}</span>}
      </div>
      <ul className={styles.list}>
        {items.map((lms) => {
          const { id, name, logo, role, open } = lms;
          const address = addressIfNeeded(lms, items);
          return (
            <li key={id}>
              <a className={styles.row} href={openLmsPath({ id })} aria-current={open || undefined}>
                <i className={styles.tile} aria-hidden="true">
                  <LmsLogo name={name} logo={logo} />
                </i>
                <span className={styles.words}>
                  <b>{name}</b>
                  {address === null ? null : <span>{address}</span>}
                  <span>{role}</span>
                </span>
                {open ? <span className={styles.open}>{OPEN_NOW}</span> : null}
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
