'use client';

import { Spinner } from '@open-lms/maker-ui';
import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { VERSION_COPY as C } from '../../_copy/course-page';
import { WRITE_COPY } from '../write-copy';
import { Quiet } from '../write-styles';
import { List } from './history-styles';
import { versionLabel, type Version } from './version-date';

export function LoadFailure({
  retry,
  message = C.failed,
}: {
  retry: () => void;
  message?: string;
}) {
  return (
    <p role="alert">
      {message}{' '}
      <Quiet type="button" onClick={retry}>
        {WRITE_COPY.again}
      </Quiet>
    </p>
  );
}

function move(event: KeyboardEvent<HTMLElement>) {
  const rows = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > button'),
  );
  const index = rows.findIndex((row) => row === event.target);
  const next: Record<string, number> = {
    Home: 0,
    End: rows.length - 1,
    ArrowDown: (index + 1) % rows.length,
    ArrowUp: (index + rows.length - 1) % rows.length,
  };
  const at = next[event.key];
  if (index >= 0 && at !== undefined) {
    event.preventDefault();
    rows[at]?.focus();
    rows[at]?.click();
  }
}

interface Props {
  versions: Version[] | 'loading' | 'failed';
  saved: Version | null | 'loading' | 'failed';
  retrySaved: () => void;
  selected: Version | null;
  choose: (version: Version | null) => void;
  retry: () => void;
  busy: boolean;
}

function useListFocus() {
  const list = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    list.current?.closest('[role="dialog"]')?.scrollTo?.({ top: 0 });
    list.current?.querySelector('button')?.focus();
  }, []);
  return list;
}

export function VersionList({ versions, selected, choose, retry, busy, saved, retrySaved }: Props) {
  const list = useListFocus();
  const row = (version: Version | null) => {
    const chosen = selected === version;
    return (
      <button
        type="button"
        key={version ? `${version.pageId}/${version.id}` : 'now'}
        aria-current={chosen || undefined}
        tabIndex={chosen ? 0 : -1}
        disabled={busy}
        onClick={() => choose(version)}
      >
        {versionLabel(version)}
        {version && 'authorName' in version && <span>{version.authorName || C.unknown}</span>}
        {!version && <span>{C.current}</span>}
      </button>
    );
  };
  return (
    <List ref={list} aria-label={C.history} onKeyDown={move}>
      <div>{C.history}</div>
      {row(null)}
      {saved === 'failed' && <LoadFailure message={C.savedFailed} retry={retrySaved} />}
      {saved && typeof saved === 'object' && row(saved)}
      {[versions, saved].includes('loading') && <Spinner label={C.loading} />}
      {versions === 'failed' && <LoadFailure retry={retry} />}
      {Array.isArray(versions) && versions.map(row)}
      {versions.length === 0 && saved === null && <p>{C.empty}</p>}
    </List>
  );
}
