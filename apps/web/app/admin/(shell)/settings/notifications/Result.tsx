import type { AdminNotification, NotificationResult } from '@open-lms/contracts';
import { Button, ChevronLeftIcon, Notice, PageHeader } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Back } from '../../../_ui/settings-styles';
import { remindAction, resultAction } from './audience-actions';
import { heading, how, path } from './copy';
import * as S from './screen-styles';

function TeamShares({ teams }: Pick<NotificationResult, 'teams'>) {
  if (!teams.length) {
    return null;
  }
  return (
    <S.Teams role="group" aria-label="Share opened by team">
      {teams.map(({ name, path, percent }, i) => (
        <div key={i}>
          <span>{path ? `${path} / ${name}` : name}</span>
          <i aria-hidden="true">
            <b style={{ width: percent + '%' }} />
          </i>
          <small>{percent}%</small>
        </div>
      ))}
    </S.Teams>
  );
}

type ReportProps = { id: string; data: NotificationResult };
function useReminder({ id, data }: ReportProps) {
  const router = useRouter();
  const [busy, lock] = useState(false);
  const [sent, mark] = useState(data.reminder === 'sent');
  const [error, say] = useState('');
  const count = data.recipients - data.opened;
  const status = useRef<HTMLSpanElement>(null);
  async function send() {
    if (busy) {
      return;
    }
    lock(true);
    const problem = await remindAction(id).catch(() => {
      router.refresh();
      return 'Check the notification list before trying again.';
    });
    lock(false);
    if (problem) {
      return say(problem);
    }
    say('');
    mark(true);
    requestAnimationFrame(() => status.current?.focus());
  }
  return { busy, sent, error, count, status, send };
}
function Reminder(props: ReportProps) {
  const { data } = props;
  const { busy, sent, error, count, status, send } = useReminder(props);
  if (!count && !sent) {
    return null;
  }
  return (
    <>
      <S.Reminder>
        <span>
          {count} {count === 1 ? 'has' : 'have'} not opened it
        </span>
        {sent ? (
          <span role="status" tabIndex={-1} ref={status}>
            Reminder sent.
          </span>
        ) : (
          <>
            {data.reminder === 'early' && <span>Reminders start after 24 hours.</span>}
            {data.reminder === 'ready' && (
              <Button variant="secondary" loading={busy} onClick={() => void send()}>
                Remind them
              </Button>
            )}
          </>
        )}
      </S.Reminder>
      {error && (
        <Notice tone="warning" role="alert">
          {error}
        </Notice>
      )}
    </>
  );
}

function useResult(row: AdminNotification) {
  const [data, show] = useState<NotificationResult | null>();
  const top = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    top.current?.focus();
    let live = true;
    void resultAction(row.id)
      .catch(() => null)
      .then((result) => {
        if (live) {
          show(result);
        }
      });
    return () => {
      live = false;
    };
  }, [row.id]);
  return { data, top };
}
export function Result({ row, close }: { row: AdminNotification; close: () => void }) {
  const { data, top } = useResult(row);
  const back = (
    <Back
      ref={top}
      href={path}
      onClick={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <ChevronLeftIcon size={16} />
      {heading}
    </Back>
  );
  return (
    <S.Screen data-result>
      <PageHeader title={row.title} breadcrumbs={back} />
      {!data ? (
        <span role="status">{data === null ? 'Could not load results.' : 'Loading results'}</span>
      ) : (
        <Report data={data} id={row.id} />
      )}
    </S.Screen>
  );
}

function Report({ data, id }: ReportProps) {
  return (
    <S.Report role="region" aria-label={how}>
      <S.Metrics>
        <S.Stat>
          <strong>{data.recipients}</strong>People
        </S.Stat>
        <S.Stat>
          <strong>{data.opened}</strong>Opened
        </S.Stat>
        {data.started !== undefined && (
          <S.Stat>
            <strong>{data.started}</strong>Started the course
          </S.Stat>
        )}
      </S.Metrics>
      <TeamShares teams={data.teams} />
      <Reminder id={id} data={data} />
    </S.Report>
  );
}
