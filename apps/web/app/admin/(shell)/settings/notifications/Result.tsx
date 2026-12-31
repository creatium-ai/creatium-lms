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

type ReportProps = { id: string; data: NotificationResult; reload: () => Promise<Loaded> };
function useReminder({ id, data, reload }: ReportProps) {
  const router = useRouter();
  const [busy, lock] = useState(false);
  const [done, mark] = useState(false);
  const sent = done || data.reminder === 'sent';
  const [error, say] = useState('');
  const count = data.waiting;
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
    // Another admin may have sent it first, or the answer got lost: the report says what is true.
    const now = await reload();
    lock(false);
    if (problem && now?.reminder !== 'sent') {
      return say(now?.waiting === 0 ? 'Nobody is left to remind.' : problem);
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
  const problem = error && (
    <Notice tone="warning" role="alert">
      {error}
    </Notice>
  );
  // Somebody may have opened it just now, and the admin still reads why nothing was sent.
  if (!count && !sent) {
    return problem || null;
  }
  return (
    <>
      <S.Reminder>
        <span>
          {count} active {count === 1 ? 'person has' : 'people have'} not opened it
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
      {sent && <span>Reminder opens count only in the Reminder row.</span>}
      {problem}
    </>
  );
}

type Loaded = NotificationResult | null;
const load = (id: string): Promise<Loaded> => resultAction(id).catch(() => null);
function useResult(row: AdminNotification) {
  const [data, show] = useState<Loaded>();
  const top = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    top.current?.focus();
    let live = true;
    void load(row.id).then((result) => live && show(result));
    return () => {
      live = false;
    };
  }, [row.id]);
  async function reload() {
    const result = await load(row.id);
    if (result) {
      show(result);
    }
    return result;
  }
  return { data, top, reload };
}
export function Result({ row, close }: { row: AdminNotification; close: () => void }) {
  const { data, top, reload } = useResult(row);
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
        <Report data={data} id={row.id} reload={reload} />
      )}
    </S.Screen>
  );
}

function Report(props: ReportProps) {
  const { data } = props;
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
      <Reminder {...props} />
    </S.Report>
  );
}
