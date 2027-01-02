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

const DELETED = { by_writer: 'Deleted by its writer', with_post: 'Deleted with its post' };

/** What the report is about: a link, as long as there is a post to open. */
function Title({ report }: { report: CommunityReport }): JSX.Element {
  const { postId, title, isReply, deleted } = report;
  return title === null || (deleted !== null && !isReply) ? (
    <strong className={styles.title}>{title ?? 'Deleted post'}</strong>
  ) : (
    <ShellLink className={styles.link} href={postPath(postId)}>
      {title}
    </ShellLink>
  );
}

/** What was written, by whom, and how many people reported it. */
function Reported({ report }: { report: CommunityReport }): JSX.Element {
  const { text, isReply, author, people, deleted, edited } = report;
  return (
    <>
      <Avatar name={nameOf(author)} />
      <div className={styles.words}>
        <Title report={report} />
        <p className={styles.facts}>
          <span>{`${isReply ? 'Reply' : 'Post'} by ${nameOf(author)}`}</span>
          <span>{reportedBy(people)}</span>
          {deleted === null ? null : <span>{DELETED[deleted]}</span>}
          {edited ? <span>Edited</span> : null}
        </p>
        <p className={styles.text}>{text}</p>
      </div>
    </>
  );
}

interface ReportProps {
  report: CommunityReport;
  changing: Changing;
}

/** Everybody else has lost it already, so there is nothing to keep and nothing to ask. */
function DoneButton({ report: { id }, changing: { busy, run } }: ReportProps): JSX.Element {
  return (
    <div className={styles.buttons}>
      <Button
        size="sm"
        variant="secondary"
        disabled={busy}
        onClick={() => void run(() => change('remove', id), { done: 'Removed.' })}
      >
        Done
      </Button>
    </div>
  );
}

function Choices({ report: { id, isReply }, changing: { busy, run } }: ReportProps): JSX.Element {
  const { asked, ask, close } = useAsking();
  return (
    <>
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
    </>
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
          <li key={report.id} className={styles.report}>
            <Reported report={report} />
            {report.deleted === null ? (
              <Choices report={report} changing={changing} />
            ) : (
              <DoneButton report={report} changing={changing} />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
