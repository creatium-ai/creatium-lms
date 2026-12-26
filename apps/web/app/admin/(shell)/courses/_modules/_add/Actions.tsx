'use client';

import { Button } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { EDITOR_COPY as C } from '../editor-copy';
import { ADD_COPY, ADD_LABEL } from './add-copy';
import * as S from './add-styles';
import { isLinked, type Choice } from './choices';
import { Receipt } from './Receipt';
import type { AddForm } from './useAddForm';
import type { NewFile } from './useNewFile';

export interface ActionsProps {
  formId: string;
  choice: Choice | null;
  form: AddForm;
  file: NewFile;
  /** A file went in with its upload: a package, or a video. */
  isStored: boolean;
  into: string;
  limit: string | null;
  onClose: () => void;
  /** Back to the first step, for one more after a file. */
  onAnother: () => void;
}

/** A file is in: one more, or that was all. */
const FileDone = ({ onClose, onAnother }: ActionsProps): JSX.Element => (
  <S.Foot>
    <Button variant="tertiary" onClick={onAnother}>
      {C.another}
    </Button>
    <Button onClick={onClose}>{C.done}</Button>
  </S.Foot>
);

/** The bottom bar: what is about to be added, and the buttons for that. */
export function Actions(props: ActionsProps): JSX.Element {
  const { formId, choice, form, file, isStored, limit, onClose } = props;
  if (isStored) {
    return <FileDone {...props} />;
  }
  return (
    <S.Foot>
      <Receipt {...props} />
      <Button variant="tertiary" onClick={onClose}>
        {form.added.length > 0 ? C.done : C.cancel}
      </Button>
      {isLinked(choice) && !form.isUpload ? (
        <Button type="submit" form={formId} disabled={limit !== null}>
          {form.isFresh ? C.added : ADD_LABEL[choice]}
        </Button>
      ) : null}
      {choice === 'file' ? (
        <Button type="submit" form={formId} disabled={limit !== null || file.file === null}>
          {form.isFresh ? C.added : ADD_COPY.addFile}
        </Button>
      ) : null}
    </S.Foot>
  );
}
