'use client';

import { MAX_FILES_OF_LESSON, type LessonFile } from '@open-lms/contracts';
import { Button, Dialog, Menu, type MenuEntry } from '@open-lms/maker-ui';
import type { JSX, RefObject } from 'react';
import { EDITOR_COPY } from '../_modules/editor-copy';
import { Soft } from '../_upload/styles';
import { aboutFile, FILE_COPY } from './file-copy';
import { FilePart } from './FilePart';
import * as S from './file-styles';
import { openFile } from './open-file';
import { useFileClosing } from './useFileClosing';
import { useFileList } from './useFileList';

const C = FILE_COPY.several;

type List = ReturnType<typeof useFileList>;

function entriesOf({ files, move, remove }: List, file: LessonFile): MenuEntry[] {
  const at = files.indexOf(file);
  return [
    { id: 'open', label: FILE_COPY.open, onSelect: () => openFile(file.fileId) },
    { id: 'up', label: EDITOR_COPY.up, disabled: at === 0, onSelect: () => move(file, -1) },
    {
      id: 'down',
      label: EDITOR_COPY.down,
      disabled: at === files.length - 1,
      onSelect: () => move(file, 1),
    },
    {
      id: 'remove',
      label: C.remove,
      danger: true,
      // A lesson always has a file.
      disabled: files.length === 1,
      onSelect: () => remove(file),
    },
  ];
}

const Listed = ({ list }: { list: List }): JSX.Element => (
  <S.Files aria-label={C.title}>
    {list.files.map((file) => (
      <li key={file.fileId}>
        <div>
          <S.Name>{file.fileName}</S.Name>
          <Soft>{aboutFile(file)}</Soft>
        </div>
        <Menu label={C.actions(file.fileName)} items={entriesOf(list, file)} />
      </li>
    ))}
  </S.Files>
);

export interface FilesDialogProps {
  /** The name of the lesson. */
  name: string;
  files: readonly LessonFile[];
  onSave: (files: readonly LessonFile[]) => void;
  onClose: () => void;
  returnFocus?: RefObject<HTMLElement | null>;
}

/** All files of one lesson: more of them, another order, or fewer. */
export function FilesDialog(props: FilesDialogProps): JSX.Element {
  const { name, files: start, onSave, onClose, returnFocus } = props;
  const list = useFileList(start);
  const { upload, files } = list;
  const closing = useFileClosing(upload, onClose);
  return (
    <>
      <Dialog
        open
        dividers
        title={C.title}
        description={name}
        onClose={closing.close}
        returnFocus={returnFocus}
        actions={
          <>
            <Button variant="tertiary" onClick={closing.close}>
              {EDITOR_COPY.cancel}
            </Button>
            <Button disabled={closing.isSending} onClick={() => onSave(files)}>
              {C.save}
            </Button>
          </>
        }
      >
        <Soft>{C.lead}</Soft>
        <Listed list={list} />
        {files.length < MAX_FILES_OF_LESSON ? <FilePart upload={upload} /> : <Soft>{C.full}</Soft>}
        <Soft>{C.done}</Soft>
      </Dialog>
      {closing.question}
    </>
  );
}
