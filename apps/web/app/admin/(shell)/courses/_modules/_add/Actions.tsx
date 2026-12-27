'use client';

import { Button } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { PackageUpload } from '../../_package/usePackageUpload';
import { EDITOR_COPY as C } from '../editor-copy';
import { ADD_LABEL, ADD_TOOL } from './add-copy';
import * as S from './add-styles';
import { isLinked, type Choice } from './choices';
import { Receipt } from './Receipt';
import type { AddForm } from './useAddForm';
import type { AddTool } from './useAddTool';

export interface ActionsProps {
  formId: string;
  choice: Choice | null;
  form: AddForm;
  tool: AddTool;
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

/** What the button that adds says. Null for a step without one. */
function addLabelOf({ choice, tool }: ActionsProps): string | null {
  if (choice === 'tool') {
    return tool.view?.kind === 'list' ? ADD_TOOL : null;
  }
  return isLinked(choice) ? ADD_LABEL[choice] : null;
}

/** The bottom bar: what is about to be added, and the buttons for that. */
export function Actions(props: ActionsProps): JSX.Element {
  const { formId, form, upload, limit, onClose } = props;
  const addLabel = addLabelOf(props);
  if (upload.stage.kind === 'done') {
    return <PackageDone {...props} />;
  }
  return (
    <S.Foot>
      <Receipt {...props} />
      <Button variant="tertiary" onClick={onClose}>
        {form.added.length > 0 ? C.done : C.cancel}
      </Button>
      {addLabel ? (
        <Button type="submit" form={formId} disabled={limit !== null}>
          {form.isFresh ? C.added : addLabel}
        </Button>
      ) : null}
    </S.Foot>
  );
}
