'use client';

import { Button } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { AddAssignment } from '../../_assignment/useAssignment';
import { EDITOR_COPY as C } from '../editor-copy';
import { ADD_ASSIGNMENT, ADD_COPY, ADD_LABEL, ADD_POLL, ADD_TOOL, addChosen } from './add-copy';
import * as S from './add-styles';
import { isLinked, type Choice } from './choices';
import type { CourseParts } from './parts/useCourseParts';
import { Receipt } from './Receipt';
import type { AddForm } from './useAddForm';
import type { AddPoll } from './useAddPoll';
import type { AddTool } from './useAddTool';
import type { DirectState } from './useDirectLessons';
import type { LibraryPackage } from './useLibraryPackage';
import type { NewFile } from './useNewFile';
import type { Picking } from './usePicking';

export interface ActionsProps {
  formId: string;
  choice: Choice | null;
  form: AddForm;
  picking: Picking;
  direct: DirectState;
  tool: AddTool;
  poll: AddPoll;
  file: NewFile;
  assignment: AddAssignment;
  parts: CourseParts;
  library: LibraryPackage;
  /** An answer is awaited, so the dialog stays. */
  isBusy: boolean;
  /** A file went in with its upload: a package, or a video. */
  isStored: boolean;
  into: string;
  limit: string | null;
  onClose: () => void;
  closeLabel?: string;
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
function addLabelOf({
  choice,
  form,
  tool,
  direct,
}: Pick<ActionsProps, 'choice' | 'form' | 'tool' | 'direct'>): string | null {
  if (direct.review) {
    return 'Add lesson';
  }
  if (choice === 'tool') {
    return tool.view?.kind === 'list' ? ADD_TOOL : null;
  }
  if (choice === 'file') {
    return ADD_COPY.addFile;
  }
  if (choice === 'poll') {
    return ADD_POLL;
  }
  if (choice === 'assignment') {
    return ADD_ASSIGNMENT;
  }
  // A package or a video goes in by itself once it is chosen.
  return isLinked(choice) && !form.isUpload ? ADD_LABEL[choice] : null;
}

/** Nothing fits, or what goes in is not there yet. */
const isHeld = ({ choice, direct, limit, file }: ActionsProps): boolean =>
  limit !== null || (choice === 'file' && file.file === null) || (direct.review && direct.disabled);

/** Adds what is chosen of another course. */
const CommitParts = ({ parts, limit }: ActionsProps): JSX.Element => (
  <Button
    onClick={() => void parts.add()}
    loading={parts.isBusy}
    disabled={limit !== null || parts.count === 0}
  >
    {addChosen(parts.count)}
  </Button>
);

function Commit(props: ActionsProps): JSX.Element | null {
  const { choice, direct, formId, limit, picking, form, tool } = props;
  const addLabel = addLabelOf({ choice, direct, form, tool });
  if (choice === 'course') {
    return <CommitParts {...props} />;
  }
  if (choice === 'library') {
    return (
      <Button onClick={picking.add} disabled={limit !== null || picking.overLimit}>
        {form.isFresh ? C.added : addChosen(picking.chosen.length)}
      </Button>
    );
  }
  return addLabel ? (
    <Button type="submit" form={formId} disabled={isHeld(props)}>
      {form.isFresh && !direct.review ? C.added : addLabel}
    </Button>
  ) : null;
}

/** The bottom bar: what is about to be added, and the buttons for that. */
export function Actions(props: ActionsProps): JSX.Element {
  const { form, isStored, onClose } = props;
  if (isStored) {
    return <FileDone {...props} />;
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
      <Button variant="secondary" onClick={onClose} disabled={props.isBusy}>
        {props.closeLabel ?? (form.added.length > 0 ? C.done : C.cancel)}
      </Button>
      <Commit {...props} />
    </S.Foot>
  );
}
