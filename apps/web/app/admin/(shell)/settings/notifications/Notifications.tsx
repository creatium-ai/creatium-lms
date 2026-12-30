'use client';

import type { AdminNotification } from '@open-lms/contracts';
import { Button, ChevronLeftIcon, ConfirmDialog, Notice, PageHeader } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useListNavigation } from '../../../_list/navigation';
import { useCleanAddress, usePaging } from '../../../_list/paging';
import { ProblemCard } from '../../../_list/ProblemCard';
import { searchHref, type SearchState } from '../../../_list/search-state';
import { SearchPager } from '../../../_list/SearchPager';
import { ListStack } from '../../../_list/styles';
import { VisuallyHidden } from '../../../_ui/parts';
import { RetryButton } from '../../../_ui/StateActions';
import { Back } from '../../../_ui/settings-styles';
import { SETTINGS_PATH } from '../../../_menu/settings-tabs';
import { cancelAction } from './actions';
import { heading, path, write } from './copy';
import { Composer, type SendOutcome } from './Composer';
import { Result } from './Result';
import { Rows } from './Rows';
import { Stack } from './styles';
import { useReview, type View } from './useReview';

const hrefOf = (state: SearchState) => searchHref(path, state);
const plural = 'notifications';
const back = (
  <Back href={SETTINGS_PATH}>
    <ChevronLeftIcon size={18} />
    Settings
  </Back>
);

function Results({ view, ask }: { view: View; ask: (row: AdminNotification) => void }) {
  const { state } = view;
  const { go, pending } = useListNavigation(state, hrefOf);
  const paging = usePaging(view, go, pending);
  useCleanAddress(view.kind === 'rows' && view.recovered, hrefOf(state));
  if (view.kind === 'problem') {
    return <ProblemCard problem={view.problem} rows={plural} clearHref={path} />;
  }
  const { rows, next } = view;
  const countText = `${rows.length} ${rows.length === 1 ? 'notification' : plural}`;
  const later = state.after !== null;
  return (
    <ListStack>
      <div
        ref={paging.results}
        role="region"
        tabIndex={-1}
        aria-label={heading}
        aria-busy={pending}
      >
        <Rows rows={rows} later={later} ask={ask} />
      </div>
      {rows.length > 0 && (later || next) && (
        <SearchPager
          label="Notification pages"
          trail="lms_notifications"
          {...{ state, next, hrefOf, pending, paging, countText }}
        />
      )}
      <VisuallyHidden role="status">{pending ? 'Loading notifications' : countText}</VisuallyHidden>
    </ListStack>
  );
}

type Outcome = { text: string; error?: boolean };
function useCancel(say: (value: Outcome) => void) {
  const [item, ask] = useState<AdminNotification | null>(null);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  async function cancel() {
    if (!item || locked.current) {
      return;
    }
    locked.current = true;
    setBusy(true);
    const done = await cancelAction(item.id).catch(() => false);
    locked.current = false;
    setBusy(false);
    ask(null);
    if (done) {
      say({ text: 'Notification canceled.' });
    } else {
      say({ text: 'Could not cancel this notification. It may have been sent.', error: true });
    }
  }
  const dialog = (
    <ConfirmDialog
      open={!!item}
      tone="danger"
      title="Cancel this notification?"
      message={item?.title}
      confirmLabel="Cancel notification"
      cancelLabel="Keep it"
      loading={busy}
      onConfirm={() => void cancel()}
      onClose={() => ask(null)}
    />
  );
  return { ask, dialog };
}

export function Notifications({ view }: { view: View }) {
  const [result, show] = useState<AdminNotification | null>(null);
  function close() {
    const id = result?.id;
    show(null);
    requestAnimationFrame(() => {
      document.getElementById('notice-' + id)?.setAttribute('open', '');
      const target =
        document.getElementById('result-' + id) ?? document.getElementById('new-notice');
      target?.focus();
    });
  }
  // The list stays behind a result, so a message being written is kept.
  return (
    <>
      {result && <Result row={result} close={close} />}
      <div hidden={!!result}>
        <List view={view} show={show} />
      </div>
    </>
  );
}

function useComposer({ view, failed, refreshing, reload }: ReturnType<typeof useReview>) {
  const router = useRouter();
  const [editor, setEditor] = useState<{ review: boolean } | null>(null);
  const review = editor?.review ?? false;
  const [said, say] = useState<Outcome | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const backLink = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (said && !said.error) {
      (backLink.current ?? opener.current)?.focus();
    }
  }, [said]);
  function finish(outcome?: SendOutcome) {
    if (outcome === 'uncertain') {
      setEditor({ review: true });
      reload();
      return;
    }
    setEditor(null);
    say(outcome ? { text: `Notification ${outcome}.` } : null);
    if (outcome && view.state.after) {
      router.replace(path);
    }
    if (!outcome) {
      requestAnimationFrame(() => opener.current?.focus());
    }
  }
  const blocked = review && (refreshing || failed || view.kind === 'problem');
  function compose() {
    say(null);
    setEditor({ review: false });
  }
  const composer = { finish, review, blocked, backLink };
  return { writing: editor !== null, compose, said, say, opener, composer };
}

type ListProps = { view: View; show: (row: AdminNotification) => void };

function List({ view, show }: ListProps) {
  const latest = useReview(view);
  const { writing, compose, said, say, opener, composer } = useComposer(latest);
  const { ask, dialog } = useCancel(say);
  const list = (
    <>
      {said && (
        <Notice role={said.error ? 'alert' : 'status'} tone={said.error ? 'warning' : 'info'}>
          {said.text}
        </Notice>
      )}
      <Results view={latest.view} ask={(row) => (row.state === 'sent' ? show(row) : ask(row))} />
      {dialog}
    </>
  );
  const retry = <RetryButton onRetry={latest.reload} />;
  // An old list could hide that a message was sent, and it would be sent twice.
  const shown = latest.failed ? (
    <Notice tone="warning" action={retry}>
      Could not load notifications.
    </Notice>
  ) : (
    list
  );
  if (writing) {
    return <Composer {...composer}>{composer.review && !latest.refreshing && shown}</Composer>;
  }
  const button = (
    <Button id="new-notice" ref={opener} onClick={compose}>
      {write}
    </Button>
  );
  return (
    <Stack>
      <PageHeader breadcrumbs={back} title={heading} actions={button} />
      {shown}
    </Stack>
  );
}
