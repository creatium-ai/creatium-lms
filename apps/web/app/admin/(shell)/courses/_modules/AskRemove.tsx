import { ConfirmDialog } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useTakesPackages } from '../_package/PackagesStatus';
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

interface ItemProps {
  editor: Editor;
  item: DraftItem;
}

export function AskRemoveItem({ editor, item }: ItemProps): JSX.Element {
  const takesPackages = useTakesPackages();
  return (
    <ConfirmDialog
      open
      tone="danger"
      title={C.removeItemTitle(item.title)}
      message={inOneLine([item.started && C.openedItem, removeWarning(item, takesPackages)])}
      confirmLabel={C.remove}
      onClose={editor.close}
      onConfirm={() => editor.removeItem(item)}
    />
  );
}

interface ModuleProps {
  draft: Draft;
  editor: Editor;
  module: DraftModule;
}

export function AskRemoveModule({ draft, editor, module }: ModuleProps): JSX.Element {
  const { items } = module;
  return (
    <ConfirmDialog
      open
      tone="danger"
      title={C.removeModuleTitle(calledIn(draft, module))}
      message={inOneLine([
        C.removeModule(items.length),
        items.some(({ started }) => started) && C.openedModule,
        items.some(({ id }) => id !== null) && C.comeBack,
      ])}
      confirmLabel={C.remove}
      onClose={editor.close}
      onConfirm={() => editor.removeModule(module)}
    />
  );
}
