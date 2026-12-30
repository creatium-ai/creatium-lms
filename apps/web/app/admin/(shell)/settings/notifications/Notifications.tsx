'use client';

import type { AdminNotification } from '@open-lms/contracts';
import { Button, ChevronLeftIcon, ConfirmDialog, Notice, PageHeader } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useRef, useState, type RefObject } from 'react';
import type { PageLoad } from '../../../_list/load-page';
import { useListNavigation } from '../../../_list/navigation';
import { useCleanAddress, usePaging } from '../../../_list/paging';
import { ProblemCard } from '../../../_list/ProblemCard';
import { searchHref, type SearchState } from '../../../_list/search-state';
import { SearchPager } from '../../../_list/SearchPager';
import { ListStack } from '../../../_list/styles';
import { VisuallyHidden } from '../../../_ui/parts';
import { Back } from '../../../_ui/settings-styles';
import { SETTINGS_PATH } from '../../../_menu/settings-tabs';
import { cancelAction } from './actions';
import { heading, path, write } from './copy';
import { Composer, type SendOutcome } from './Composer';
import { Result } from './Result';
import { Rows } from './Rows';
import { Stack } from './styles';

type View = PageLoad<SearchState, AdminNotification>;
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
function useCancel(say: (value: Outcome) => void, focus: RefObject<HTMLButtonElement | null>) {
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
      requestAnimationFrame(() => focus.current?.focus());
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
  if (result) {
    return (
      <Result
        row={result}
        close={() => {
          show(null);
          requestAnimationFrame(() => {
            document.getElementById('notice-' + result.id)?.setAttribute('open', '');
            const target =
              document.getElementById('result-' + result.id) ??
              document.getElementById('new-notice');
            target?.focus();
          });
        }}
      />
    );
  }
  return <List view={view} show={show} />;
}
function List({ view, show }: { view: View; show: (row: AdminNotification) => void }) {
  const router = useRouter();
  const [writing, setWriting] = useState(false);
  const [said, say] = useState<Outcome | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const { ask, dialog } = useCancel(say, opener);
  function close(outcome?: SendOutcome) {
    setWriting(false);
    const sent = outcome && outcome !== 'uncertain';
    say(sent ? { text: `Notification ${outcome}.` } : null);
    if (outcome && view.state.after) {
      router.replace(path);
    }
    if (outcome === 'uncertain') {
      router.refresh();
    }
    requestAnimationFrame(() => opener.current?.focus());
  }
  if (writing) {
    return <Composer close={close} />;
  }
  return <Page {...{ opener, setWriting, said, view, show, ask, dialog }} />;
}
type PageProps = ReturnType<typeof useCancel> & {
  opener: RefObject<HTMLButtonElement | null>;
  setWriting: (value: boolean) => void;
  said: Outcome | null;
  view: View;
  show: (row: AdminNotification) => void;
};
function Page({ opener, setWriting, said, view, show, ask, dialog }: PageProps) {
  const button = (
    <Button id="new-notice" ref={opener} onClick={() => setWriting(true)}>
      {write}
    </Button>
  );
  return (
    <Stack>
      <PageHeader breadcrumbs={back} title={heading} actions={button} />
      {said && (
        <Notice role={said.error ? 'alert' : 'status'} tone={said.error ? 'warning' : 'info'}>
          {said.text}
        </Notice>
      )}
      <Results view={view} ask={(row) => (row.state === 'sent' ? show(row) : ask(row))} />
      {dialog}
    </Stack>
  );
}
