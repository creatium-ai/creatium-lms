'use client';

import { ConfirmDialog } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useTakesPackages } from '../_package/PackagesStatus';
import { AssignmentDialog } from '../_assignment/AssignmentDialog';
import { AddDialog } from './_add/AddDialog';
import { itemAt, placeOf } from './changes';
import {
  calledIn,
  changedTo,
  hasPage,
  isPackage,
  isUploadedVideo,
  needsUpload,
  pageOf,
  type Draft,
  type DraftItem,
  type DraftModule,
} from './draft';
import { EDITOR_COPY as C } from './editor-copy';
import { ItemDialog } from './ItemDialog';
import { ReplaceFileDialog } from '../_lesson-file/ReplaceFileDialog';
import type { ItemDialogProps } from './LessonDialog';
import { MoveDialog } from './MoveDialog';
import { PackInPage } from './PackInPage';
import { ReplaceDialog } from './ReplaceDialog';
import type { PackageAsk, Packing } from '../_write/packing';
import { ToolItemDialog } from './ToolItemDialog';
import { VideoDialog } from './VideoDialog';
import { Writer } from '../_write/Writer';
import type { Editor } from './useEditor';
import { useWritingEnd } from './useWritingEnd';
import { atItem, type PackageHost } from './usePackageItem';

export interface AskedProps {
  draft: Draft;
  /** The modules as they are stored. */
  stored?: Draft;
  editor: Editor;
  packages: PackageHost;
}

interface WriteProps extends AskedProps {
  module: DraftModule;
  /** Of the lesson, which is there once it has words. */
  itemKey: string;
}

/** One that people opened as a page alone stays one. */
function usePacking({ draft, editor, packages, itemKey }: WriteProps): Packing {
  const takesPackages = useTakesPackages();
  const item = itemAt(draft, itemKey);
  const has = item?.content.kind === 'scorm';
  const canAdd = takesPackages && (has || item?.started !== true);
  const ask = (asked: PackageAsk) =>
    item ? <PackInPage {...{ draft, item, editor, packages }} {...asked} /> : null;
  return { has, ...(canAdd ? { ask } : {}) };
}

function WritePage(props: WriteProps): JSX.Element {
  const { draft, stored = [], editor, packages, module, itemKey } = props;
  const item = itemAt(draft, itemKey);
  // The saved lesson stays in the stored modules even when its draft moves or gets a new page.
  const saved = item?.id ? itemAt(stored, item.id) : undefined;
  const packing = usePacking(props);
  const done = useWritingEnd({ draft, stored, editor, packages, module, itemKey });
  return (
    <Writer
      title={item?.title ?? ''}
      pageId={item ? pageOf(item.content) : null}
      savedPageId={saved && pageOf(saved.content)}
      isCopy={item?.libraryItemId !== undefined}
      isInCourse={hasPage(itemAt(stored, itemKey), item)}
      savesCourse={packages.isDraft}
      packing={packing}
      onWritten={(written) => editor.written(itemKey, module, written)}
      onClose={done}
      onLeave={() => editor.stopWriting(itemKey, module.key, item?.title)}
    />
  );
}

type ItemProps = AskedProps & { item: DraftItem; module: DraftModule };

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

function AskRemoveItem({ editor, item }: ItemProps): JSX.Element {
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

type ModuleProps = AskedProps & { module: DraftModule };

function AskRemoveModule({ draft, editor, module }: ModuleProps): JSX.Element {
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

/** Puts another package, video or file in the place of the one the lesson has. */
function Replace({ editor, item, module, packages }: ItemProps): JSX.Element {
  const dialog = { onClose: editor.close, returnFocus: editor.back };
  const onReplaced = () => editor.replaced(item);
  if (isUploadedVideo(item.content)) {
    return <VideoDialog {...{ packages, ...dialog }} place={atItem(item)} onAdded={onReplaced} />;
  }
  if (item.content.kind !== 'file') {
    return <ReplaceDialog {...{ item, packages, onReplaced, ...dialog }} />;
  }
  return (
    <ReplaceFileDialog
      lead={C.replaceFileLead(item.title)}
      onReplace={(file) =>
        editor.changeItem(changedTo(item, { ...item, content: { kind: 'file', file } }), module)
      }
      {...dialog}
    />
  );
}

/** The dialog that has the fields of this kind of lesson. */
function ChangeItem(props: ItemDialogProps): JSX.Element {
  const { kind } = props.item.content;
  if (kind === 'assignment') {
    return <AssignmentDialog {...props} />;
  }
  return kind === 'lti' ? <ToolItemDialog {...props} /> : <ItemDialog {...props} />;
}

function AboutItem(props: ItemProps): JSX.Element {
  const { draft, editor, item, module } = props;
  const dialog = { draft, item, module, onClose: editor.close, returnFocus: editor.back };
  switch (editor.asking?.kind) {
    case 'change':
      return <ChangeItem {...dialog} onSave={editor.changeItem} />;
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
      return <Replace {...props} />;
  }
}

function AboutModule(props: ModuleProps): JSX.Element {
  const { draft, stored, editor, packages, module } = props;
  const { asking, close, back } = editor;
  switch (asking?.kind) {
    case 'write':
      return <WritePage {...{ draft, stored, editor, module, packages }} itemKey={asking.key} />;
    case 'add':
      return (
        <AddDialog
          {...{ draft, module, packages }}
          start={asking.as}
          onSave={editor.addItem}
          onRename={editor.renameItem}
          onInto={editor.addInto}
          onUploaded={editor.uploaded}
          onWrite={() => editor.write(module.key)}
          onClose={close}
          returnFocus={back}
        />
      );
    default:
      return <AskRemoveModule {...props} />;
  }
}

/** The dialog that is open over the list, if one is. */
export function dialogFor(props: AskedProps): JSX.Element | null {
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
