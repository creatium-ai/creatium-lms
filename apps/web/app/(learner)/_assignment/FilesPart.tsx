'use client';

import { HAND_IN_FILE_TYPES } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import { useId, useRef, type ChangeEvent, type JSX } from 'react';
import { HandInFiles } from '../../_ui/HandInFiles';
import { handInFileAddress } from '../_client/hand-in-files';
import { ASSIGNMENT_COPY as C, removeText } from './copy';
import * as S from './styles';
import type { WorkFiles } from './use-work-files';

interface FilesPartProps {
  files: WorkFiles;
  attemptId: string;
  disabled: boolean;
}

interface AddProps {
  hintId: string;
  isBusy: boolean;
  disabled: boolean;
  add: WorkFiles['add'];
}

/** The button stands for the field of the browser, which alone can open the choice of files. */
const AddFiles = ({ hintId, isBusy, disabled, add }: AddProps): JSX.Element => {
  const picker = useRef<HTMLInputElement>(null);
  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = [...(event.target.files ?? [])];
    event.target.value = '';
    if (chosen.length > 0) {
      void add(chosen);
    }
  };
  return (
    <>
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        aria-label={C.addFile}
        accept={HAND_IN_FILE_TYPES.join(',')}
        onChange={choose}
      />
      <Button
        variant="secondary"
        loading={isBusy}
        busyLabel={C.addingFile}
        disabled={disabled}
        aria-describedby={hintId}
        onClick={() => picker.current?.click()}
      >
        {C.addFile}
      </Button>
    </>
  );
};

/** Files beside the answer. The button opens the phone's or computer's own way to choose them. */
export function FilesPart({ files, attemptId, disabled }: FilesPartProps): JSX.Element {
  const id = useId();
  const label = useRef<HTMLSpanElement>(null);
  const { kept, problem, isBusy, add, remove } = files;
  return (
    <S.Files role="group" aria-labelledby={`${id}-label`}>
      <S.Prompt ref={label} id={`${id}-label`} tabIndex={-1}>
        {C.files}
      </S.Prompt>
      <HandInFiles
        label={C.files}
        files={kept}
        hrefOf={(file) => handInFileAddress(attemptId, file.id)}
        action={(file) => (
          <Button
            size="sm"
            variant="tertiary"
            aria-label={removeText(file.name)}
            disabled={disabled || isBusy}
            onClick={() => void remove(file).then(() => label.current?.focus())}
          >
            {C.remove}
          </Button>
        )}
      />
      <AddFiles hintId={`${id}-hint`} isBusy={isBusy} disabled={disabled} add={add} />
      <S.Quiet id={`${id}-hint`}>{C.filesHint}</S.Quiet>
      <S.Problem role="alert">{problem}</S.Problem>
    </S.Files>
  );
}
