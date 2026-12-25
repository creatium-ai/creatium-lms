'use client';

import { ConfirmDialog } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useTakesPackages } from '../_package/PackagesStatus';
import { itemAt, placeOf } from './changes';
import { isPackage, type Draft, type DraftItem, type DraftModule } from './draft';
import { EDITOR_COPY as C } from './editor-copy';
import { ItemDialog } from './ItemDialog';
import { MoveDialog } from './MoveDialog';
import { ReplaceDialog } from './ReplaceDialog';
import type { Editor } from './useEditor';
import type { PackageHost } from './usePackageItem';

export interface AskedProps {
  draft: Draft;
  editor: Editor;
  packages: PackageHost;
}

type ItemProps = AskedProps & { item: DraftItem; module: DraftModule };

const inOneLine = (sentences: readonly (string | false)[]): string =>
  sentences.filter(Boolean).join(' ');

function AskRemoveItem({ editor, item }: ItemProps): JSX.Element {
  const takesPackages = useTakesPackages();
  const { started, content } = item;
  return (
    <ConfirmDialog
      open
      tone="danger"
      title={C.removeItemTitle(item.title)}
      message={inOneLine([
        started && C.openedItem,
        isPackage(content) && C.removePackage(takesPackages),
      ])}
      confirmLabel={C.remove}
      onClose={editor.close}
      onConfirm={() => editor.removeItem(item)}
    />
  );
}

function AskRemoveModule({ editor, module }: Omit<ItemProps, 'item'>): JSX.Element {
  const { title, items } = module;
  return (
    <ConfirmDialog
      open
      tone="danger"
      title={C.removeModuleTitle(title)}
      message={inOneLine([
        C.removeModule(items.length),
        items.some(({ started }) => started) && C.openedModule,
      ])}
      confirmLabel={C.remove}
      onClose={editor.close}
      onConfirm={() => editor.removeModule(module)}
    />
  );
}

function AboutItem(props: ItemProps): JSX.Element {
  const { draft, editor, item, module, packages } = props;
  const dialog = { draft, item, module, onClose: editor.close, returnFocus: editor.back };
  switch (editor.asking?.kind) {
    case 'change':
      return (
        <ItemDialog
          {...dialog}
          packages={packages}
          onSave={editor.changeItem}
          onInto={editor.addInto}
          onUploaded={editor.uploaded}
        />
      );
    case 'move':
      return (
        <MoveDialog
          {...dialog}
          onMove={(to) => editor.moveItem(item, { moduleKey: to.key, index: to.items.length })}
        />
      );
    case 'remove_item':
      return <AskRemoveItem {...props} />;
    default:
      return (
        <ReplaceDialog
          {...{ item, packages }}
          onReplaced={() => editor.replaced(item)}
          onClose={editor.close}
          returnFocus={editor.back}
        />
      );
  }
}

/** The dialog that is open over the list, if one is. */
export function Asked(props: AskedProps): JSX.Element | null {
  const { draft, editor, packages } = props;
  const { asking, close, back } = editor;
  if (asking === null) {
    return null;
  }
  if (asking.kind === 'add' || asking.kind === 'remove_module') {
    const key = asking.kind === 'add' ? asking.moduleKey : asking.key;
    const module = draft.find((one) => one.key === key);
    if (!module) {
      return null;
    }
    return asking.kind === 'add' ? (
      <ItemDialog
        {...{ draft, module, packages }}
        item={null}
        onSave={editor.addItem}
        onInto={editor.addInto}
        onUploaded={editor.uploaded}
        onClose={close}
        returnFocus={back}
      />
    ) : (
      <AskRemoveModule {...props} module={module} />
    );
  }
  const item = itemAt(draft, asking.key);
  const module = draft.find(({ key }) => key === placeOf(draft, asking.key)?.moduleKey);
  return item && module ? <AboutItem {...props} item={item} module={module} /> : null;
}
