'use client';

import type { LessonFile } from '@open-lms/contracts';
import type { JSX } from 'react';
import { FilesDialog } from '../_lesson-file/FilesDialog';
import { changedTo, type DraftItem, type DraftModule } from './draft';
import { filesIn } from './files-of';
import type { Editor } from './useEditor';

interface ChangeFilesProps {
  editor: Editor;
  item: DraftItem;
  module: DraftModule;
}

/** The files of a lesson, which can be one or several. */
export function ChangeFiles({ editor, item, module }: ChangeFilesProps): JSX.Element | null {
  const { content } = item;
  if (content.kind !== 'file') {
    return null;
  }
  const save = ([file = content.file, ...more]: readonly LessonFile[]) =>
    editor.changeItem(changedTo(item, { ...item, content: { kind: 'file', file, more } }), module);
  return (
    <FilesDialog
      name={item.title}
      files={filesIn(content)}
      onSave={save}
      onClose={editor.close}
      returnFocus={editor.back}
    />
  );
}
