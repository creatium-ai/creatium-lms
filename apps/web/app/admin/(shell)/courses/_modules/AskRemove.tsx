'use client';

import { ConfirmDialog } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useTakesPackages } from '../_package/PackagesStatus';
import { useSignedUp } from '../_sessions/useSignedUp';
import {
  calledIn,
  isPackage,
  needsUpload,
  type Draft,
  type DraftItem,
  type DraftModule,
} from './draft';
import { EDITOR_COPY as C } from './editor-copy';
import type { Editor } from './useEditor';

interface RemoveProps {
  courseId?: string;
  editor: Editor;
}
type ItemProps = RemoveProps & { item: DraftItem };
type ModuleProps = RemoveProps & { draft: Draft; module: DraftModule };

const inOneLine = (sentences: readonly (string | false)[]): string =>
  sentences.filter(Boolean).join(' ');

function removeWarning(item: DraftItem, takesPackages: boolean): string | false {
  if (item.id !== null) {
    return C.comesBack;
  }
  if (!needsUpload(item)) {
    return false;
  }
  return isPackage(item.content) ? C.removePackage(takesPackages) : C.removeVideo;
}

/** Asks before a lesson goes, with what goes along and what comes back. */
export function AskRemoveItem({ courseId, editor, item }: ItemProps): JSX.Element {
  const takesPackages = useTakesPackages();
  const signedUp = useSignedUp(courseId, [item]);
  return (
    <ConfirmDialog
      open
      tone="danger"
      title={C.removeItemTitle(item.title)}
      message={inOneLine([
        item.started && C.openedItem,
        signedUp,
        removeWarning(item, takesPackages),
      ])}
      confirmLabel={C.remove}
      onClose={editor.close}
      onConfirm={() => editor.removeItem(item)}
    />
  );
}

/** The same for a module with its lessons. */
export function AskRemoveModule({ courseId, draft, editor, module }: ModuleProps): JSX.Element {
  const { items } = module;
  const signedUp = useSignedUp(courseId, items);
  return (
    <ConfirmDialog
      open
      tone="danger"
      title={C.removeModuleTitle(calledIn(draft, module))}
      message={inOneLine([
        C.removeModule(items.length),
        items.some(({ started }) => started) && C.openedModule,
        signedUp,
        items.some(({ id }) => id !== null) && C.comeBack,
      ])}
      confirmLabel={C.remove}
      onClose={editor.close}
      onConfirm={() => editor.removeModule(module)}
    />
  );
}
