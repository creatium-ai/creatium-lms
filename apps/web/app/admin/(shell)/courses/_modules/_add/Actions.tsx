'use client';

import { Button } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { PackageUpload } from '../../_package/usePackageUpload';
import { EDITOR_COPY as C } from '../editor-copy';
import { ADD_LABEL, addChosen } from './add-copy';
import * as S from './add-styles';
import { isLinked, type Choice } from './choices';
import { Receipt } from './Receipt';
import type { AddForm } from './useAddForm';
import type { Picking } from './usePicking';

export interface ActionsProps {
  formId: string;
  choice: Choice | null;
  form: AddForm;
  picking: Picking;
  upload: PackageUpload;
  into: string;
  limit: string | null;
  onClose: () => void;
  /** Back to the first step, for one more after a package. */
  onAnother: () => void;
}

/** A package is in: one more, or that was all. */
const PackageDone = ({ onClose, onAnother }: ActionsProps): JSX.Element => (
  <S.Foot>
    <Button variant="tertiary" onClick={onAnother}>
      {C.another}
    </Button>
    <Button onClick={onClose}>{C.done}</Button>
  </S.Foot>
);

/** Adds what is typed, or what is chosen in the library. */
function Add({ formId, choice, form, picking, limit }: ActionsProps): JSX.Element | null {
  const isFull = limit !== null;
  if (choice === 'library') {
    return (
      <Button disabled={isFull} onClick={picking.add}>
        {form.isFresh ? C.added : addChosen(picking.chosen.length)}
      </Button>
    );
  }
  return isLinked(choice) ? (
    <Button type="submit" form={formId} disabled={isFull}>
      {form.isFresh ? C.added : ADD_LABEL[choice]}
    </Button>
  ) : null;
}

/** The bottom bar: what is about to be added, and the buttons for that. */
export function Actions(props: ActionsProps): JSX.Element {
  const { form, upload, onClose } = props;
  if (upload.stage.kind === 'done') {
    return <PackageDone {...props} />;
  }
  return (
    <S.Foot>
      <Receipt {...props} />
      <Button variant="tertiary" onClick={onClose}>
        {form.added.length > 0 ? C.done : C.cancel}
      </Button>
      <Add {...props} />
    </S.Foot>
  );
}
