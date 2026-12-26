'use client';

import type { CertificateDetails } from '@open-lms/contracts';
import type { JSX } from 'react';
import styles from './certificate.module.css';

const dates = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

function Day({ iso }: { iso: string }): JSX.Element {
  return <time dateTime={iso}>{dates.format(new Date(iso))}</time>;
}

function Seal({ valid }: { valid: boolean }): JSX.Element {
  return (
    <svg className={styles.seal} viewBox="-52 -52 104 104" aria-hidden="true">
      {Array.from({ length: 18 }, (_, i) => (
        <ellipse key={i} rx="50" ry="29" transform={`rotate(${i * 10})`} />
      ))}
      <circle r="25" />
      <path d={valid ? 'M-11 0l7 7 15-15' : 'M-8 0h16'} />
    </svg>
  );
}

function Dates({ award }: { award: CertificateDetails }): JSX.Element {
  return (
    <dl className={styles.dates}>
      <div>
        <dt>Completed</dt>
        <dd>
          <Day iso={award.completedOn} />
        </dd>
      </div>
      <div>
        <dt>Expiration</dt>
        <dd>{award.expiresOn ? <Day iso={award.expiresOn} /> : 'Never'}</dd>
      </div>
    </dl>
  );
}

const labels = { valid: 'Valid', expired: 'Expired', withdrawn: 'Withdrawn' };

/** A standalone printable view. Only display details returned for the current viewer. */
export function Certificate({ award }: { award: CertificateDetails }): JSX.Element {
  return (
    <article className={styles.page} aria-label="Certificate of completion">
      <div className={styles.document}>
        <p className={styles.company}>{award.company}</p>
        <Seal valid={award.status === 'valid'} />
        <h1>Certificate of completion</h1>
        <p className={styles.name}>{award.recipient}</p>
        <p>completed the course</p>
        <p className={styles.course}>{award.course}</p>
        <Dates award={award} />
        <p className={styles.status} data-state={award.status}>
          {labels[award.status]}
        </p>
      </div>
      {award.status === 'valid' ? (
        <button type="button" className={styles.print} onClick={() => window.print()}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 8V3h12v5M6 18H3V8h18v10h-3M6 14h12v7H6zM17 11h1" />
          </svg>
          Print or save as PDF
        </button>
      ) : null}
    </article>
  );
}
