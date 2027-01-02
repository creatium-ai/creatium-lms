'use client';

import { useEffect, useRef, useState, type JSX } from 'react';
import { failureText } from '../_copy/reasons';
import { FilePart } from '../_lesson-file/FilePart';
import { useFileClosing } from '../_lesson-file/useFileClosing';
import {
  titleFrom,
  useFileUpload,
  type FileSource,
  type FileUpload,
} from '../_lesson-file/useFileUpload';
import type { AddItemDialogProps } from './AddItemDialog';
import { EditItemDialog } from './change/EditItemDialog';
import { movedItem, type MovedItem } from './change/moved-item';
import { ITEM_COPY as C, ITEM_TITLE, NOT_ADDED } from './copy';
import { ItemFormDialog } from './ItemFormDialog';
import { useAddItem, type ItemForm } from './useAddItem';

/** The file goes into the form with what it is called, unless someone gave it a name already. */
function useFileOf({ values, set }: ItemForm): FileUpload {
  const upload = useFileUpload();
  const given = useRef('');
  const fileId = upload.file?.fileId ?? '';
  /** What the form is called after this file. Nothing once someone typed a name. */
  const named = (fileName: string | null | undefined): { title?: string } => {
    if (!fileName || values.title !== given.current) {
      return {};
    }
    given.current = titleFrom(fileName);
    return { title: given.current };
  };
  // Only when it is another file: `set` is a new function at every draw. Some files only have
  // their name now.
  useEffect(() => set({ fileId, ...named(upload.file?.fileName) }), [fileId]);
  const choose = (file: FileSource) => {
    set(named(file instanceof File ? file.name : file.fileName));
    upload.choose(file);
  };
  return { ...upload, choose };
}

/** Adds a file to the library: it is sent as soon as it is chosen, and added with its name. */
export function AddFileDialog(props: Omit<AddItemDialogProps, 'kind'>): JSX.Element {
  const { onAdded, onClose, returnFocus } = props;
  const [moved, setMoved] = useState<MovedItem | null>(null);
  const form = useAddItem('file', onAdded, (latest, typed) => setMoved(movedItem(latest, typed)));
  const upload = useFileOf(form);
  const closing = useFileClosing(upload, onClose);
  // Somebody else has changed it since an earlier try: from here on it is a change of that item.
  if (moved) {
    return <EditItemDialog {...moved} onSaved={onAdded} onClose={onClose} />;
  }
  return (
    <>
      <ItemFormDialog
        title={ITEM_TITLE.file}
        form={form}
        first={<FilePart upload={upload} busy={form.busy} />}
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
