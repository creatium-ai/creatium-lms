'use client';

import type { CommunityReport } from '@open-lms/contracts';
import { Avatar, Button } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ShellLink, VisuallyHidden } from '../../admin/_ui/parts';
import { postPath } from '../_ui/routes';
import { change } from './actions';
import styles from './community.module.css';
import { RemoveDialog, useAsking } from './RemoveDialog';
import { type Changing, useChange } from './useChange';
import { nameOf } from './words';

const reportedBy = (people: number): string =>
  `Reported by ${people === 1 ? '1 person' : `${people} people`}`;

/** What was written, by whom, and how many people reported it. */
function Reported({ report }: { report: CommunityReport }): JSX.Element {
  const { postId, title, text, isReply, author, people, edited } = report;
  return (
    <>
      <Avatar name={nameOf(author)} />
      <div className={styles.words}>
        <ShellLink className={styles.link} href={postPath(postId)}>
          {title}
        </ShellLink>
        <p className={styles.facts}>
          <span>{`${isReply ? 'Reply' : 'Post'} by ${nameOf(author)}`}</span>
          <span>{reportedBy(people)}</span>
          {edited ? <span>Edited</span> : null}
        </p>
        <p className={styles.text}>{text}</p>
      </div>
    </>
  );
}

function Report({ report, changing }: { report: CommunityReport; changing: Changing }) {
  const { id, isReply } = report;
  const { asked, ask, close } = useAsking();
  const { busy, run } = changing;
  return (
    <li className={styles.report}>
      <Reported report={report} />
      <div className={styles.buttons}>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => void run(() => change('keep', id), { done: 'Kept.' })}
        >
          Keep
        </Button>
        <Button size="sm" variant="secondary" disabled={busy} onClick={ask}>
          Remove
        </Button>
      </div>
      <RemoveDialog
        open={asked}
        isReply={isReply}
        busy={busy}
        onClose={close}
        onConfirm={() => void run(() => change('remove', id), { done: 'Removed.' }).then(close)}
      />
    </li>
  );
}

/** What people reported, for whoever runs the space. Nothing at all while nothing waits. */
export function Reports({ reports }: { reports: readonly CommunityReport[] }): JSX.Element | null {
  const changing = useChange();
  const { error, said } = changing;
  const words = (
    <>
      <VisuallyHidden role="status">{said}</VisuallyHidden>
      {error === null ? null : <p role="alert">{error}</p>}
    </>
  );
  return reports.length === 0 ? (
    words
  ) : (
    <section className={styles.card} aria-label="Reported">
      <h2 className={styles.heading}>Reported</h2>
      {words}
      <ul className={styles.rows}>
        {reports.map((report) => (
          <Report key={report.id} report={report} changing={changing} />
        ))}
      </ul>
    </section>
  );
}
