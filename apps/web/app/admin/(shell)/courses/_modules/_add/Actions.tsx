'use client';

import { Button } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { EDITOR_COPY as C } from '../editor-copy';
import { ADD_COPY, ADD_LABEL, ADD_TOOL } from './add-copy';
import * as S from './add-styles';
import { isLinked, type Choice } from './choices';
import { Receipt } from './Receipt';
import type { AddForm } from './useAddForm';
import type { AddTool } from './useAddTool';
import type { NewFile } from './useNewFile';

export interface ActionsProps {
  formId: string;
  choice: Choice | null;
  form: AddForm;
  file: NewFile;
  tool: AddTool;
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

/** What the button that adds says. Null for a step without one. */
function addLabelOf({ choice, form, tool }: ActionsProps): string | null {
  if (choice === 'tool') {
    return tool.view?.kind === 'list' ? ADD_TOOL : null;
  }
  if (choice === 'file') {
    return ADD_COPY.addFile;
  }
  // A package or a video goes in by itself once it is chosen.
  return isLinked(choice) && !form.isUpload ? ADD_LABEL[choice] : null;
}

/** The bottom bar: what is about to be added, and the buttons for that. */
export function Actions(props: ActionsProps): JSX.Element {
  const { formId, choice, form, file, isStored, limit, onClose } = props;
  const addLabel = addLabelOf(props);
  const isUnready = choice === 'file' && file.file === null;
  if (isStored) {
    return <FileDone {...props} />;
  }
  return (
    <S.Foot>
      <Receipt {...props} />
      <Button variant="tertiary" onClick={onClose}>
        {form.added.length > 0 ? C.done : C.cancel}
      </Button>
      {addLabel ? (
        <Button type="submit" form={formId} disabled={limit !== null || isUnready}>
          {form.isFresh ? C.added : addLabel}
        </Button>
      ) : null}
    </S.Foot>
  );
}
