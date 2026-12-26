'use client';

import { useState } from 'react';
import { FILE_COPY } from '../../_lesson-file/file-copy';
import { isOnItsWay, titleFrom, useFileUpload } from '../../_lesson-file/useFileUpload';
import { useClosing } from '../../_upload/useClosing';
import { nextKey, oneLine, type Draft, type DraftItem } from '../draft';
import type { AddForm } from './useAddForm';

interface NewFileOptions {
  draft: Draft;
  form: Pick<AddForm, 'wentIn'>;
  onSave: (item: DraftItem) => void;
  onClose: () => void;
}

/** A new lesson that is a file: sending it, what it is called, and adding it. */
export function useNewFile({ draft, form, onSave, onClose }: NewFileOptions) {
  const upload = useFileUpload();
  // Null until someone types: it is then called what its file is.
  const [typed, setTyped] = useState<string | null>(null);
  const { stage, file } = upload;
  const isSending = isOnItsWay(stage);
  const words = FILE_COPY.closing;
  const closing = useClosing({ isSending, words, cancel: upload.cancel, onClose });
  const fileName = 'fileName' in stage ? stage.fileName : (file?.fileName ?? '');
  const title = typed ?? titleFrom(fileName);

  const submit = () => {
    if (!file) {
      return;
    }
    const name = oneLine(title) || titleFrom(file.fileName) || file.fileName;
    const content = { kind: 'file', file } as const;
    onSave({
      key: nextKey(draft),
      id: null,
      title: name,
      description: null,
      content,
      started: false,
    });
    // Ready for the next one, as several usually go in at once.
    upload.again();
    setTyped(null);
    form.wentIn(name);
  };
  return { upload, closing, title, setTitle: setTyped, submit, file, isSending };
}

export type NewFile = ReturnType<typeof useNewFile>;
