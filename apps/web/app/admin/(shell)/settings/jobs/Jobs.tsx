'use client';

import { styled } from '@mui/material/styles';
import type { BackgroundJob } from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type Ref } from 'react';
import { RowName, Rows, RowValue, RowWords, rowLine } from '../../../_ui/settings-styles';
import { askAgain } from './actions';
import { when } from './when';

const Row = styled('li')(
  ({ theme }) => rowLine(theme),
  ({ theme }) => ({
    flexWrap: 'wrap',
    overflowWrap: 'anywhere',
    [theme.breakpoints.down('sm')]: { flexDirection: 'column', alignItems: 'start' },
  }),
);
const Words = styled(RowWords)(({ theme }) => ({
  [theme.breakpoints.down('sm')]: { display: 'grid', flex: 'auto', width: '100%' },
}));
const Status = styled(RowValue)({
  whiteSpace: 'normal',
  overflow: 'visible',
  '&:empty': { position: 'absolute' },
});

const outcomeText = {
  failed: 'Failed',
  worked: 'Worked',
  stopped: 'Stopped',
  running: 'Running',
  never: 'Never ran',
};
const messages = {
  requested: 'Will run again shortly',
  changed: 'This job changed. Reload the page to see how it did.',
  refused: 'You no longer have access to this job.',
  unavailable: 'Could not confirm the request. Reload the page to check.',
  idle: '',
};

function Retry({ item }: { item: BackgroundJob }) {
  const [answer, setAnswer] = useState<keyof typeof messages>('idle');
  const [busy, setBusy] = useState(false);
  const { runId, job, name } = item;
  // Fresh results say more than the last answer: a retried run may have failed again.
  useEffect(() => setAnswer('idle'), [item]);
  const said = useRef<HTMLDivElement>(null);
  // The button is gone by now, and focus with it.
  useEffect(() => {
    if (answer !== 'idle' && document.activeElement === document.body) {
      said.current?.focus();
    }
  }, [answer]);
  async function send(id: string) {
    setBusy(true);
    try {
      setAnswer(await askAgain(job, id));
    } catch {
      setAnswer('unavailable');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {item.canRetry && !item.retryRequested && runId && answer === 'idle' ? (
        <Button
          variant="secondary"
          loading={busy}
          aria-label={`Try again for ${name}`}
          onClick={() => void send(runId)}
        >
          Try again
        </Button>
      ) : null}
      <Status ref={said} role="status" tabIndex={-1} aria-label={name}>
        {item.retryRequested ? messages.requested : messages[answer]}
      </Status>
    </>
  );
}

interface ResultProps {
  item: BackgroundJob;
  now: Date | null;
  at: Ref<HTMLDivElement>;
}

function Result({ item, now, at: place }: ResultProps) {
  const { failures, outcome } = item;
  const stopped = outcome === 'stopped';
  const at = stopped ? item.startedAt : (item.finishedAt ?? item.startedAt);
  return (
    <Status ref={place} tabIndex={-1}>
      {outcomeText[outcome]}
      {at && now ? (
        <>
          {stopped ? ', started' : ''}
          <time dateTime={at}> {when(at, now, outcome)}</time>
        </>
      ) : null}
      {failures > 0 ? ` (${failures} ${failures === 1 ? 'failure' : 'failures'})` : null}
    </Status>
  );
}

function JobRow({ item, now }: Omit<ResultProps, 'at'>) {
  const result = useRef<HTMLDivElement>(null);
  const hasFocus = useRef(false);
  // Fresh results can take the button away, and focus with it.
  useEffect(() => {
    if (hasFocus.current && document.activeElement === document.body) {
      result.current?.focus();
    }
  }, [item]);
  return (
    <Row onFocus={() => (hasFocus.current = true)} onBlur={() => (hasFocus.current = false)}>
      <Words>
        <RowName>{item.name}</RowName>
        <Result item={item} now={now} at={result} />
      </Words>
      {item.turnedOff ? <Status>Turned off</Status> : null}
      {item.importBlocked && !item.turnedOff ? (
        <Status>Start or resume the company move through the admin API.</Status>
      ) : null}
      {item.canRetry || item.retryRequested ? <Retry item={item} /> : null}
    </Row>
  );
}

const problem = ({ outcome, importBlocked }: BackgroundJob) =>
  importBlocked || outcome === 'failed' || outcome === 'stopped';

/** Asks for the newest results every minute, also after a try that failed. */
function useNewest() {
  const router = useRouter();
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => {
      setNow(new Date());
      router.refresh();
    }, 60_000);
    return () => clearInterval(timer);
  }, [router]);
  return now;
}

export function JobsUnavailable() {
  useNewest();
  return (
    <Notice tone="warning" role="alert">
      Could not load background jobs. Reload the page.
    </Notice>
  );
}

export function Jobs({ items }: { items: BackgroundJob[] }) {
  const now = useNewest();
  const sorted = items.toSorted((a, b) => Number(problem(b)) - Number(problem(a)));
  const healthy = !items.some(problem) && items.some((job) => job.lastSuccess && !job.turnedOff);
  return (
    <>
      {healthy ? <Status>Everything is working.</Status> : null}
      <Rows component="ul">
        {sorted.map((item) => (
          <JobRow key={item.job} item={item} now={now} />
        ))}
      </Rows>
    </>
  );
}
