'use client';

import { ConfirmDialog } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useTakesPackages } from '../_package/PackagesStatus';
import { itemAt, placeOf } from './changes';
import type { Draft, DraftItem, DraftModule } from './draft';
import { EDITOR_COPY as C } from './editor-copy';
import { ItemDialog } from './ItemDialog';
import { MoveDialog } from './MoveDialog';
import { ReplaceDialog } from './ReplaceDialog';
import { Writer } from '../_write/Writer';
import type { Editor } from './useEditor';
import type { PackageHost } from './usePackageItem';

export interface AskedProps {
  draft: Draft;
  editor: Editor;
  packages: PackageHost;
}

interface WriteProps extends Pick<AskedProps, 'draft' | 'editor'> {
  module: DraftModule;
  /** Of the lesson, which is there once it has words. */
  itemKey: string;
}

function WritePage({ draft, editor, module, itemKey }: WriteProps): JSX.Element {
  const item = itemAt(draft, itemKey);
  const stop = () => editor.stopWriting(itemKey, module.key);
  return (
    <Writer
      key={itemKey}
      title={item?.title ?? ''}
      pageId={item?.content.kind === 'page' ? item.content.pageId : null}
      isCopy={item?.libraryItemId !== undefined}
      onWritten={(written) => editor.written(itemKey, module, written)}
      onClose={stop}
      onLeave={stop}
    />
  );
}

type ItemProps = AskedProps & { item: DraftItem; module: DraftModule };

function AskRemoveItem({ editor, item }: ItemProps): JSX.Element {
  const takesPackages = useTakesPackages();
  return (
    <ConfirmDialog
      open
      tone="danger"
      title={C.removeItemTitle(item.title)}
      message={C.removePackage(takesPackages)}
      confirmLabel={C.remove}
      onClose={editor.close}
      onConfirm={() => editor.removeItem(item)}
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

type ModuleProps = AskedProps & { module: DraftModule };

function AboutModule({ draft, editor, packages, module }: ModuleProps): JSX.Element {
  const { asking, close, back } = editor;
  switch (asking?.kind) {
    case 'write':
      return <WritePage {...{ draft, editor, module }} itemKey={asking.key} />;
    case 'add':
      return (
        <ItemDialog
          {...{ draft, module, packages }}
          item={null}
          onSave={editor.addItem}
          onInto={editor.addInto}
          onUploaded={editor.uploaded}
          onWrite={() => editor.write(module.key)}
          onClose={close}
          returnFocus={back}
        />
      );
    default:
      return (
        <ConfirmDialog
          open
          tone="danger"
          title={C.removeModuleTitle(module.title)}
          message={C.removeModule(module.items.length)}
          confirmLabel={C.remove}
          onClose={close}
          onConfirm={() => editor.removeModule(module)}
        />
      );
  }
}

/** The dialog that is open over the list, if one is. */
export function Asked(props: AskedProps): JSX.Element | null {
  const { draft, editor } = props;
  const { asking } = editor;
  if (asking === null) {
    return null;
  }
  if (asking.kind === 'write' || asking.kind === 'add' || asking.kind === 'remove_module') {
    const key = asking.kind === 'remove_module' ? asking.key : asking.moduleKey;
    const about = draft.find((one) => one.key === key);
    return about ? <AboutModule {...props} module={about} /> : null;
  }
  const item = itemAt(draft, asking.key);
  const module = draft.find(({ key }) => key === placeOf(draft, asking.key)?.moduleKey);
  return item && module ? <AboutItem {...props} item={item} module={module} /> : null;
}
