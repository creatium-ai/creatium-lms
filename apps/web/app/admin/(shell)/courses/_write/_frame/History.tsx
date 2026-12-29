'use client';

import type { PageDoc } from '@open-lms/contracts';
import { Button, ChevronLeftIcon } from '@open-lms/maker-ui';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { VisuallyHidden } from '../../../../_ui/parts';
import { VERSION_COPY as C } from '../../_copy/course-page';
import { PAGE_CALLS, VERSION_CALLS } from '../pages-client';
import { CHANGED_COPY, STATE_TEXT } from '../write-copy';
import { Quiet, State } from '../write-styles';
import * as S from './history-styles';
import { Frame } from './styles';
import type { HistoryPage } from './useHistory';
import { versionLabel, type Version } from './version-date';
import { VersionList } from './VersionList';
import { VersionSheet } from './VersionSheet';

type Trouble = 'changed' | 'failed' | 'plain';

interface Props {
  page: HistoryPage;
  title: string;
  height: number;
  zoom: number;
  onClose: () => void;
  onReread: () => void;
  onRestore: (version: Version, doc: PageDoc) => Promise<Trouble | null>;
}

async function listVersions({ id, savedPageId, doc }: HistoryPage): Promise<Version[] | 'failed'> {
  const [list, saved] = await Promise.all([
    VERSION_CALLS.list(savedPageId ?? id),
    savedPageId ? PAGE_CALLS.read(savedPageId) : null,
  ]);
  if (!list.ok) {
    return 'failed';
  }
  const versions = list.data.versions.sort(
    (a, b) => Date.parse(b.writtenAt) - Date.parse(a.writtenAt),
  );
  if (saved?.ok && JSON.stringify(saved.data.doc) !== JSON.stringify(doc)) {
    return [{ id: 'saved', doc: saved.data.doc }, ...versions];
  }
  return versions;
}

function useVersions(page: HistoryPage) {
  const [versions, setVersions] = useState<Version[] | 'loading' | 'failed'>('loading');
  const [selected, setSelected] = useState<Version | null>(null);
  const [doc, setDoc] = useState<PageDoc | 'loading' | 'failed'>(page.doc);
  useEffect(() => {
    if (versions !== 'loading') {
      return;
    }
    let left = false;
    void listVersions(page).then((answer) => {
      if (!left) {
        setVersions(answer);
      }
    });
    return () => {
      left = true;
    };
  }, [page, versions]);
  useEffect(() => {
    if (doc !== 'loading' || !selected) {
      return;
    }
    let left = false;
    void VERSION_CALLS.read(page.savedPageId ?? page.id, selected.id).then((answer) => {
      if (!left) {
        setDoc(answer.ok ? answer.data.doc : 'failed');
      }
    });
    return () => {
      left = true;
    };
  }, [page, selected, doc]);
  const choose = (version: Version | null) => {
    setSelected(version);
    const source = version ?? page;
    setDoc('doc' in source ? source.doc : 'loading');
  };
  return { versions, selected, doc, choose, retry: () => setVersions('loading') };
}

function useRestore(props: Props, { selected, doc }: ReturnType<typeof useVersions>) {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const blocked = Boolean(props.page.doc.book && typeof doc === 'object' && !doc.book);
  const restore = async () => {
    if (blocked || lock.current || !selected || typeof doc !== 'object') {
      return;
    }
    lock.current = true;
    setBusy(true);
    setTrouble(null);
    setTrouble(await props.onRestore(selected, doc));
    setBusy(false);
    lock.current = false;
  };
  const problem: Trouble | null = blocked ? 'plain' : trouble;
  return { busy, trouble: problem, restore, clear: () => setTrouble(null) };
}

function HistoryBar({
  props,
  action,
  disabled,
}: {
  props: Props;
  action: ReturnType<typeof useRestore>;
  disabled: boolean;
}) {
  return (
    <S.Bar>
      <Button
        variant="tertiary"
        startIcon={<ChevronLeftIcon />}
        disabled={action.busy}
        onClick={props.onClose}
      >
        {C.back}
      </Button>
      <span>{props.title}</span>
      <Button
        disabled={disabled || action.busy || action.trouble === 'plain'}
        loading={action.busy}
        onClick={() => void action.restore()}
      >
        {C.restore}
      </Button>
    </S.Bar>
  );
}

function Problem({ trouble, onReread }: { trouble: Trouble; onReread: () => void }) {
  const message = { plain: C.plain, failed: C.lost, changed: STATE_TEXT.changed };
  return (
    <State role="alert" style={{ gridArea: 'auto', justifyContent: 'center' }}>
      {message[trouble]}
      {trouble === 'changed' && (
        <Quiet type="button" onClick={onReread}>
          {CHANGED_COPY.theirs}
        </Quiet>
      )}
    </State>
  );
}

function useEscape(busy: boolean, onClose: () => void) {
  useEffect(() => {
    const back = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', back);
    return () => document.removeEventListener('keydown', back);
  }, [busy, onClose]);
}

export function History(props: Props) {
  const { page, height, title, onClose, onReread } = props;
  const list = useVersions(page);
  const { selected, doc } = list;
  const action = useRestore(props, list);
  const choose = (version: Version | null) => {
    if (version !== selected) {
      action.clear();
      list.choose(version);
    }
  };
  useEscape(action.busy, onClose);
  const when = versionLabel(selected);
  return (
    <Frame
      style={{ '--history-top': `${height}px`, '--sheet-zoom': props.zoom / 100 } as CSSProperties}
    >
      <HistoryBar props={props} action={action} disabled={!selected || typeof doc !== 'object'} />
      {action.trouble && <Problem trouble={action.trouble} onReread={onReread} />}
      <VisuallyHidden role="status">{typeof doc === 'object' && C.showing(when)}</VisuallyHidden>
      <S.Area>
        <VersionList {...list} choose={choose} busy={action.busy} />
        <VersionSheet
          key={selected?.id}
          title={title}
          doc={doc}
          retry={() => list.choose(selected)}
        />
      </S.Area>
    </Frame>
  );
}
