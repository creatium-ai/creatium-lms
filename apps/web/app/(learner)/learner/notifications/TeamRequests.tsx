'use client';

import {
  MAX_REQUEST_REASON,
  type AnswerTeamRequestBody,
  type TeamRequest,
  type TeamRequests as Waiting,
} from '@open-lms/contracts';
import { Button, TextField } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { moreText, nameOf, TEAM_COPY as COPY } from './team-copy';
import { useTeamRequests } from './use-team-requests';
import inbox from './inbox.module.css';
import styles from './team.module.css';

interface RequestProps {
  request: TeamRequest;
  busy: boolean;
  onAnswer: (body: AnswerTeamRequestBody) => void;
}

/** Room for a few words to the person, before the request is declined. */
function Decline(props: RequestProps & { onCancel: () => void }): JSX.Element {
  const { request, busy, onAnswer, onCancel } = props;
  const [reason, setReason] = useState('');
  const words = reason.trim();
  return (
    <form
      className={styles.decline}
      aria-label={`${COPY.decline} ${nameOf(request)}`}
      onSubmit={(event) => {
        event.preventDefault();
        onAnswer({ approve: false, ...(words && { reason: words }) });
      }}
    >
      <TextField
        autoFocus
        label={COPY.reason}
        hint={COPY.reasonHint}
        placeholder={COPY.reasonExample}
        maxLength={MAX_REQUEST_REASON}
        value={reason}
        readOnly={busy}
        onChange={({ target }) => setReason(target.value)}
      />
      <div className={styles.buttons}>
        <Button type="submit" loading={busy}>
          {COPY.decline}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onCancel}>
          {COPY.cancel}
        </Button>
      </div>
    </form>
  );
}

function Request(props: RequestProps): JSX.Element {
  const { request, busy, onAnswer } = props;
  const [declining, setDeclining] = useState(false);
  const name = nameOf(request);
  return (
    <li className={inbox.card}>
      <span className={inbox.title}>{name}</span>
      <span className={inbox.message}>{request.course}</span>
      {declining ? (
        <Decline {...props} onCancel={() => setDeclining(false)} />
      ) : (
        <div className={styles.buttons}>
          <Button
            aria-label={`${COPY.approve} ${name}`}
            loading={busy}
            onClick={() => onAnswer({ approve: true })}
          >
            {COPY.approve}
          </Button>
          <Button
            variant="secondary"
            aria-label={`${COPY.decline} ${name}`}
            disabled={busy}
            onClick={() => setDeclining(true)}
          >
            {COPY.decline}
          </Button>
        </div>
      )}
    </li>
  );
}

/** Courses that people who report to this person asked for. Not there when nobody asks. */
export function TeamRequests({ waiting }: { waiting: Waiting }): JSX.Element | null {
  const { title, requests, busy, said, problem, answer } = useTeamRequests(waiting);
  if (requests.length === 0 && said === null) {
    return null;
  }
  return (
    <section className={styles.team} aria-label={COPY.title}>
      <h2 ref={title} tabIndex={-1}>
        {COPY.title}
      </h2>
      <p role="status">{said}</p>
      <p role="alert">{problem}</p>
      {requests.length > 0 && (
        <ul>
          {requests.map((request) => (
            <Request
              key={request.id}
              request={request}
              busy={busy === request.id}
              onAnswer={(body) => void answer(request, body)}
            />
          ))}
        </ul>
      )}
      {waiting.total > waiting.requests.length && (
        <p>{moreText(waiting.requests.length, waiting.total)}</p>
      )}
    </section>
  );
}
