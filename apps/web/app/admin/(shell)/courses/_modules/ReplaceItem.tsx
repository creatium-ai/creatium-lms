'use client';

import type { JSX } from 'react';
import { ReplaceFileDialog } from '../_lesson-file/ReplaceFileDialog';
import { changedTo, isUploadedVideo, type DraftItem, type DraftModule } from './draft';
import { EDITOR_COPY as C } from './editor-copy';
import { ReplaceDialog } from './ReplaceDialog';
import type { Editor } from './useEditor';
import { atItem, type PackageHost } from './usePackageItem';
import { VideoDialog } from './VideoDialog';

interface ReplaceItemProps {
  editor: Editor;
  item: DraftItem;
  module: DraftModule;
  packages: PackageHost;
}

/** Puts another package, video or file in the place of the one the lesson has. */
export function ReplaceItem({ editor, item, module, packages }: ReplaceItemProps): JSX.Element {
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
