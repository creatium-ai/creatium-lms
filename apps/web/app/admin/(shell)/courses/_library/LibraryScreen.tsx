'use client';

import type { LibraryKind } from '@open-lms/contracts';
import { Button, Notice, PageHeader } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useRef, useState, type JSX } from 'react';
import { PageStack } from '../../../_ui/parts';
import { AddChooser } from './AddChooser';
import { AddItemDialog, type AddItemDialogProps } from './AddItemDialog';
import { addedText, LIBRARY_COPY as C } from './copy';
import { LIBRARY_PATH, libraryHref } from './library-state';
import { LibraryList } from './LibraryList';
import type { LibraryView } from './load';

export interface LibraryScreenProps {
  view: LibraryView;
  refusedSearch?: boolean;
  /** There are courses that open one thing of their own, to show the way to. */
  hasOwn?: boolean;
}

interface AddingProps extends Omit<AddItemDialogProps, 'kind'> {
  adding: LibraryKind | 'choose' | null;
  onKind: (kind: LibraryKind) => void;
}

/** First what to add, then the form for it. */
function Adding({ adding, onKind, onAdded, ...rest }: AddingProps): JSX.Element | null {
  if (adding === null) {
    return null;
  }
  return adding === 'choose' ? (
    <AddChooser {...rest} onKind={onKind} />
  ) : (
    <AddItemDialog {...rest} kind={adding} onAdded={onAdded} />
  );
}

/** The library: its heading and the way to add to it, then the items. */
export function LibraryScreen(props: LibraryScreenProps): JSX.Element {
  const { view, refusedSearch = false, hasOwn = false } = props;
  const router = useRouter();
  const [adding, setAdding] = useState<LibraryKind | 'choose' | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const [added, setAdded] = useState<string | null>(null);
  const open = () => {
    setAdded(null);
    setAdding('choose');
  };
  const close = () => setAdding(null);
  const onAdded = (title: string) => {
    close();
    setAdded(title);
    // The newest comes first, but a search or a later page could still hide it.
    if (libraryHref(view.state) !== LIBRARY_PATH) {
      router.push(LIBRARY_PATH);
    }
  };
  return (
    <PageStack>
      <PageHeader
        title={C.title}
        description={C.intro}
        actions={
          <Button ref={addButton} aria-haspopup="dialog" onClick={open}>
            {C.add}
          </Button>
        }
      />
      {added === null ? null : (
        <Notice tone="info" role="status">
          {addedText(added)}
        </Notice>
      )}
      <LibraryList view={view} refusedSearch={refusedSearch} hasOwn={hasOwn} />
      <Adding {...{ adding, onAdded }} onKind={setAdding} onClose={close} returnFocus={addButton} />
    </PageStack>
  );
}
