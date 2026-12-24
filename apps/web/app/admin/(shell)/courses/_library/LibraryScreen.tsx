'use client';

import { Notice, PageHeader } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import { PageStack } from '../../../_ui/parts';
import { AddItemDialog } from './AddItemDialog';
import { AddMenu } from './AddMenu';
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

/** The library: its heading and the way to add to it, then the items. */
export function LibraryScreen(props: LibraryScreenProps): JSX.Element {
  const { view, refusedSearch = false, hasOwn = false } = props;
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  const open = () => {
    setAdded(null);
    setAdding(true);
  };
  const onAdded = (title: string) => {
    setAdding(false);
    setAdded(title);
    // The newest comes first, but a search or a later page could still hide it.
    if (libraryHref(view.state) !== LIBRARY_PATH) {
      router.push(LIBRARY_PATH);
    }
  };
  return (
    <PageStack>
      <PageHeader title={C.title} description={C.intro} actions={<AddMenu onItem={open} />} />
      {added === null ? null : (
        <Notice tone="info" role="status">
          {addedText(added)}
        </Notice>
      )}
      <LibraryList view={view} refusedSearch={refusedSearch} hasOwn={hasOwn} />
      {adding ? <AddItemDialog onAdded={onAdded} onClose={() => setAdding(false)} /> : null}
    </PageStack>
  );
}
