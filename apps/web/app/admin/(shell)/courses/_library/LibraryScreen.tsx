'use client';

import { Notice, PageHeader } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import { refreshAfterChange } from '../../../../_update/old-page';
import { PageStack } from '../../../_ui/parts';
import type { SectionMessage } from '../_course/section-parts';
import { AddButton, Adding } from './Adding';
import { AskedOfItem } from './change/AskedOfItem';
import { restoringText } from './change/change-copy';
import { ArchivePending, type AskItem } from './change/ItemMenu';
import { useItemChanges } from './change/useItemChanges';
import { addedText, LIBRARY_COPY as C } from './copy';
import { LIBRARY_PATH, libraryHref } from './library-state';
import { LibraryList } from './LibraryList';
import type { LibraryView } from './load';
import { Said } from './Said';
import { useAdding } from './useAdding';

export interface LibraryScreenProps {
  view: LibraryView;
  refusedSearch?: boolean;
  /** There are courses that open one thing of their own, to show the way to. */
  hasOwn?: boolean;
}

/** What is open over the list, what was said last, and what each action does. */
function useScreen(view: LibraryView) {
  const router = useRouter();
  const [said, setSaid] = useState<SectionMessage | null>(null);
  const changes = useItemChanges(view, setSaid);
  const onAdded = (title: string) => {
    setSaid({ ok: true, text: addedText(title) });
    // The newest comes first, but a search or a later page could still hide it.
    if (libraryHref(view.state) !== LIBRARY_PATH) {
      router.push(LIBRARY_PATH);
    }
  };
  const onStart = () => setSaid(null);
  const adding = useAdding({
    shown: view,
    onStart,
    onAdded,
    onChanged: () => refreshAfterChange(router),
  });
  // A page has no form: changing it is writing it.
  const ask: AskItem = (kind, item) => {
    setSaid(null);
    if (kind === 'edit' && item.pageId) {
      adding.page.goOn(item);
    } else {
      changes.ask(kind, item);
    }
  };
  return { adding, said, changes, ask };
}

/** The library: its heading and the way to add to it, then the items. */
export function LibraryScreen(props: LibraryScreenProps): JSX.Element {
  const { view, refusedSearch = false, hasOwn = false } = props;
  const { adding, said, changes, ask } = useScreen(view);
  return (
    <PageStack>
      <PageHeader title={C.title} description={C.intro} actions={<AddButton adding={adding} />} />
      {said === null ? null : <Said said={said} />}
      {changes.restoring !== null ? (
        <Notice tone="info" role="status">
          {restoringText(changes.restoring)}
        </Notice>
      ) : null}
      <ArchivePending value={changes.busy}>
        <LibraryList {...{ view, refusedSearch, hasOwn }} onAsk={ask} />
      </ArchivePending>
      <Adding adding={adding} />
      <AskedOfItem changes={changes} />
    </PageStack>
  );
}
