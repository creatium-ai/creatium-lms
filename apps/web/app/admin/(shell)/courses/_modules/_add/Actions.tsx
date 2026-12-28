'use client';

import { Button } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { PackageUpload } from '../../_package/usePackageUpload';
import { EDITOR_COPY as C } from '../editor-copy';
import { ADD_LABEL, ADD_TOOL, addChosen } from './add-copy';
import * as S from './add-styles';
import { isLinked, type Choice } from './choices';
import { Receipt } from './Receipt';
import type { AddForm } from './useAddForm';
import type { AddTool } from './useAddTool';
import type { DirectState } from './useDirectLessons';
import type { Picking } from './usePicking';

export interface ActionsProps {
  formId: string;
  choice: Choice | null;
  form: AddForm;
  picking: Picking;
  direct: DirectState;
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
function addLabelOf({
  choice,
  tool,
  direct,
}: Pick<ActionsProps, 'choice' | 'tool' | 'direct'>): string | null {
  if (direct.review) {
    return 'Add lesson';
  }
  if (choice === 'tool') {
    return tool.view?.kind === 'list' ? ADD_TOOL : null;
  }
  return isLinked(choice) ? ADD_LABEL[choice] : null;
}

function Commit({
  choice,
  direct,
  formId,
  limit,
  picking,
  form,
  tool,
}: ActionsProps): JSX.Element | null {
  const addLabel = addLabelOf({ choice, direct, tool });
  if (choice === 'library') {
    return (
      <Button onClick={picking.add} disabled={limit !== null || picking.overLimit}>
        {form.isFresh ? C.added : addChosen(picking.chosen.length)}
      </Button>
    );
  }
  const disabled = limit !== null || (direct.review && direct.disabled);
  return addLabel ? (
    <Button type="submit" form={formId} disabled={disabled}>
      {form.isFresh && !direct.review ? C.added : addLabel}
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
    <S.Foot
      data-start={props.choice === null ? '' : undefined}
      data-initial={
        props.choice === null && !props.direct.review && !form.added.length ? '' : undefined
      }
      data-library-foot={props.choice === 'library' ? '' : undefined}
    >
      <Receipt {...props} />
      <Button variant="secondary" onClick={onClose} disabled={props.direct.library.busy}>
        {form.added.length > 0 ? C.done : C.cancel}
      </Button>
      <Commit {...props} />
    </S.Foot>
  );
}
