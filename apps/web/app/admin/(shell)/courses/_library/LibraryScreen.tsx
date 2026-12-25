'use client';

import { Button, PageHeader } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useRef, useState, type JSX } from 'react';
import { PageStack } from '../../../_ui/parts';
import type { SectionMessage } from '../_course/section-parts';
import { AddChooser } from './AddChooser';
import { AddItemDialog, type AddItemDialogProps } from './AddItemDialog';
import { Writer } from '../_write/Writer';
import { AskedOfItem } from './change/AskedOfItem';
import type { AskItem } from './change/ItemMenu';
import { useItemChanges } from './change/useItemChanges';
import { addedText, LIBRARY_COPY as C, type LinkedKind } from './copy';
import { LIBRARY_PATH, libraryHref } from './library-state';
import { LibraryList } from './LibraryList';
import type { LibraryView } from './load';
import { Said } from './Said';
import { useLibraryPage } from './useLibraryPage';

export interface LibraryScreenProps {
  view: LibraryView;
  refusedSearch?: boolean;
  /** There are courses that open one thing of their own, to show the way to. */
  hasOwn?: boolean;
}

interface AddingProps extends Omit<AddItemDialogProps, 'kind'> {
  adding: LinkedKind | 'choose' | null;
  onKind: (kind: LinkedKind) => void;
  onWrite: () => void;
}

/** First what to add, then the form for it. */
function Adding({ adding, onKind, onWrite, onAdded, ...rest }: AddingProps): JSX.Element | null {
  if (adding === null) {
    return null;
  }
  return adding === 'choose' ? (
    <AddChooser {...rest} onKind={onKind} onWrite={onWrite} />
  ) : (
    <AddItemDialog {...rest} kind={adding} onAdded={onAdded} />
  );
}

/** The page of the library that is being written, if one is. */
function OpenPage({ page }: { page: ReturnType<typeof useLibraryPage> }): JSX.Element | null {
  return page.open ? (
    <Writer
      title={page.open.title}
      pageId={page.open.pageId}
      onWritten={page.written}
      onClose={page.close}
      onLeave={page.leave}
    />
  ) : null;
}

/** What is open over the list, what was said last, and what each action does. */
function useScreen(view: LibraryView) {
  const router = useRouter();
  const [adding, setAdding] = useState<LinkedKind | 'choose' | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const [said, setSaid] = useState<SectionMessage | null>(null);
  const changes = useItemChanges(view, setSaid);
  const open = () => {
    setSaid(null);
    setAdding('choose');
  };
  const close = () => setAdding(null);
  const onAdded = (title: string) => {
    close();
    setSaid({ ok: true, text: addedText(title) });
    // The newest comes first, but a search or a later page could still hide it.
    if (libraryHref(view.state) !== LIBRARY_PATH) {
      router.push(LIBRARY_PATH);
    }
  };
  const page = useLibraryPage(onAdded, router.refresh);
  // A page has no form: changing it is writing it.
  const ask: AskItem = (kind, item) => {
    setSaid(null);
    if (kind === 'edit' && item.pageId) {
      page.goOn(item);
    } else {
      changes.ask(kind, item);
    }
  };
  const write = () => {
    close();
    page.write();
  };
  return { adding, setAdding, addButton, said, changes, open, close, onAdded, page, ask, write };
}

/** The library: its heading and the way to add to it, then the items. */
export function LibraryScreen(props: LibraryScreenProps): JSX.Element {
  const { view, refusedSearch = false, hasOwn = false } = props;
  const { adding, addButton, said, page, ...on } = useScreen(view);
  return (
    <PageStack>
      <PageHeader
        title={C.title}
        description={C.intro}
        actions={
          <Button ref={addButton} aria-haspopup="dialog" onClick={on.open}>
            {C.add}
          </Button>
        }
      />
      {said === null ? null : <Said said={said} />}
      <LibraryList {...{ view, refusedSearch, hasOwn }} onAsk={on.ask} />
      <OpenPage page={page} />
      <Adding
        adding={adding}
        onAdded={on.onAdded}
        onWrite={on.write}
        onKind={on.setAdding}
        onClose={on.close}
        returnFocus={addButton}
      />
      <AskedOfItem changes={on.changes} />
    </PageStack>
  );
}
