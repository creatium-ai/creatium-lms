'use client';

import { PageHeader } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import { useOpened } from '../../../_list/useOpened';
import { refreshAfterChange } from '../../../../_update/old-page';
import { ActionLink, PageStack } from '../../../_ui/parts';
import type { SectionMessage } from '../_course/section-parts';
import { QUESTIONS_PATH } from '../_questions/question-state';
import { AddButton, Adding } from './Adding';
import { AskedOfItem } from './change/AskedOfItem';
import type { AskItem } from './change/ItemMenu';
import { useItemChanges } from './change/useItemChanges';
import { addedText, LIBRARY_COPY as C } from './copy';
import { LIBRARY_PATH, libraryHref } from './library-state';
import { LibraryList } from './LibraryList';
import type { LibraryCard, LibraryView } from './load';
import { Said } from './Said';
import { useAdding } from './useAdding';

export interface LibraryScreenProps {
  view: LibraryView;
  refusedSearch?: boolean;
  /** There are courses that open one thing of their own, to show the way to. */
  hasOwn?: boolean;
  /** The address asked for this item. */
  opened?: LibraryCard;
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
  const { view, refusedSearch = false, hasOwn = false, opened } = props;
  const { adding, said, changes, ask } = useScreen(view);
  useOpened(opened, libraryHref(view.state), (item) => {
    // A package has nothing to fill in: the list shows it.
    if (item.content || item.pageId || item.assessment) {
      ask('edit', item);
    }
  });
  return (
    <PageStack>
      <PageHeader
        title={C.title}
        description={C.intro}
        actions={
          <>
            <ActionLink href={QUESTIONS_PATH}>{C.questions}</ActionLink>
            <AddButton adding={adding} />
          </>
        }
      />
      {said === null ? null : <Said said={said} />}
      <LibraryList {...{ view, refusedSearch, hasOwn }} onAsk={ask} />
      <Adding adding={adding} />
      <AskedOfItem changes={changes} />
    </PageStack>
  );
}
