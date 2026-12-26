'use client';

import { useEffect, useRef, type JSX } from 'react';
import { failureText } from '../_copy/reasons';
import { FILE_COPY as F } from '../_lesson-file/file-copy';
import { FilePart } from '../_lesson-file/FilePart';
import {
  isOnItsWay,
  titleFrom,
  useFileUpload,
  type FileUpload,
} from '../_lesson-file/useFileUpload';
import { useClosing } from '../_upload/useClosing';
import type { AddItemDialogProps } from './AddItemDialog';
import { ITEM_COPY as C, ITEM_TITLE, NOT_ADDED } from './copy';
import { ItemFormDialog } from './ItemFormDialog';
import { useAddItem, type ItemForm } from './useAddItem';

/** The file goes into the form with what it is called, unless someone gave it a name already. */
function useFileOf({ values, set }: ItemForm): FileUpload {
  const upload = useFileUpload();
  const given = useRef('');
  const fileId = upload.file?.fileId ?? '';
  // Only when it is another file: `set` is a new function at every draw.
  useEffect(() => set({ fileId }), [fileId]);
  const choose = (file: File) => {
    const title = titleFrom(file.name);
    if (values.title === given.current) {
      set({ title });
      given.current = title;
    }
    upload.choose(file);
  };
  return { ...upload, choose };
}

/** Adds a file to the library: it is sent as soon as it is chosen, and added with its name. */
export function AddFileDialog(props: Omit<AddItemDialogProps, 'kind'>): JSX.Element {
  const { onAdded, onClose, returnFocus } = props;
  const form = useAddItem('file', onAdded);
  const upload = useFileOf(form);
  const isSending = isOnItsWay(upload.stage);
  const closing = useClosing({ isSending, words: F.closing, cancel: upload.cancel, onClose });
  return (
    <>
      <ItemFormDialog
        title={ITEM_TITLE.file}
        form={form}
        first={<FilePart upload={upload} />}
        isUnready={upload.file === null}
        problem={form.problem && failureText(form.problem, NOT_ADDED)}
        submit={{ label: C.add, busy: C.adding }}
        onClose={closing.close}
        returnFocus={returnFocus}
      />
      {closing.question}
    </>
  );
}
