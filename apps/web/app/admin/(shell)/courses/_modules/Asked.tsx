'use client';

import type { JSX } from 'react';
import { AddDialog } from './_add/AddDialog';
import { itemAt } from './changes';
import {
  changedTo,
  hasPage,
  isUploadedVideo,
  pageOf,
  type Draft,
  type DraftItem,
  type DraftModule,
} from './draft';
import { AskHideItem, AskHideModule } from './AskHide';
import { AskRemoveItem, AskRemoveModule } from './AskRemove';
import { EDITOR_COPY as C } from './editor-copy';
import { ItemDialog } from './ItemDialog';
import { ReplaceFileDialog } from '../_lesson-file/ReplaceFileDialog';
import { ModuleSettings } from './ModuleSettings';
import { askedAbout } from './module-asked';
import { MoveDialog } from './MoveDialog';
import { ReplaceDialog } from './ReplaceDialog';
import { ToolItemDialog } from './ToolItemDialog';
import { VideoDialog } from './VideoDialog';
import { Writer } from '../_write/Writer';
import type { Editor } from './useEditor';
import { usePacking } from './usePacking';
import { useWritingEnd } from './useWritingEnd';
import { atItem, type PackageHost } from './usePackageItem';

export interface AskedProps {
  /** Of the stored course. Left out while there is none yet. */
  courseId?: string;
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
type ModuleProps = AskedProps & { module: DraftModule };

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

function AboutItem(props: ItemProps): JSX.Element {
  const { draft, editor, item, module } = props;
  const dialog = { draft, item, module, onClose: editor.close, returnFocus: editor.back };
  switch (editor.asking?.kind) {
    case 'change':
      return item.content.kind === 'lti' ? (
        <ToolItemDialog {...dialog} onSave={editor.changeItem} />
      ) : (
        <ItemDialog {...dialog} onSave={editor.changeItem} />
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
    case 'hide_item':
      return <AskHideItem {...props} />;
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
    case 'module_settings':
      return (
        <ModuleSettings
          module={module}
          onSave={(opens) => editor.openModule(module, opens)}
          onClose={close}
          returnFocus={back}
        />
      );
    case 'hide_module':
      return <AskHideModule {...props} />;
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
  const { module, item, isGone } = askedAbout(draft, asking);
  if (!module || isGone) {
    return null;
  }
  return item ? (
    <AboutItem {...props} item={item} module={module} />
  ) : (
    <AboutModule {...props} module={module} />
  );
}
