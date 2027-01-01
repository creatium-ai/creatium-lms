'use client';

import { ConfirmDialog } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useKeptPlaces } from '../_sessions/useSignedUp';
import { calledIn, type Draft, type DraftItem, type DraftModule } from './draft';
import { EDITOR_COPY as C } from './editor-copy';
import { sessionsHidden } from './hide-actions';
import type { Editor } from './useEditor';

interface HideProps {
  courseId?: string;
  editor: Editor;
}

/** Asks before a classroom session goes out of sight, and says that nobody loses a place. */
export const AskHideItem = ({
  courseId,
  editor,
  item,
}: HideProps & { item: DraftItem }): JSX.Element => (
  <ConfirmDialog
    open
    title={C.hideTitle(item.title)}
    message={useKeptPlaces(courseId, [item])}
    confirmLabel={C.hide}
    onClose={editor.close}
    onConfirm={() => editor.hideItem(item, true)}
  />
);

/** The same for a module with one in it. */
export const AskHideModule = ({
  courseId,
  draft,
  editor,
  module,
}: HideProps & { draft: Draft; module: DraftModule }): JSX.Element => (
  <ConfirmDialog
    open
    title={C.hideTitle(calledIn(draft, module))}
    message={useKeptPlaces(courseId, sessionsHidden(module))}
    confirmLabel={C.hide}
    onClose={editor.close}
    onConfirm={() => editor.hideModule(module, true)}
  />
);
