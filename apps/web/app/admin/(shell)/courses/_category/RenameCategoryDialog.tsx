'use client';

import { MAX_CATEGORY_LENGTH } from '@open-lms/contracts';
import { Button, Dialog, Notice, TextField } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import { Problem } from '../_form/CourseForm';
import { Form } from '../_form/styles';
import {
  changesText,
  mergedDueText,
  mergeText,
  RENAME_COPY as C,
  renameTitle,
} from './category-copy';
import { useRenameForm, type RenameEnd } from './useRenameForm';

export interface RenameCategoryDialogProps {
  category: string;
  onEnd: (end: RenameEnd) => void;
  onClose: () => void;
  /** A name was sent and no answer came: it may have been saved. */
  onLost: (to: string, merge: boolean) => void;
}

type FormState = ReturnType<typeof useRenameForm>;

/** What saving would do. It is told as it changes, since the button changes with it. */
function Effect({ effect }: Pick<FormState, 'effect'>): JSX.Element {
  return (
    <div role="status">
      {effect?.other ? (
        <>
          <Notice tone="warning">{mergeText(effect.other, effect.count)}</Notice>
          <p>{mergedDueText(effect.other)}</p>
        </>
      ) : null}
      {effect && !effect.other ? changesText(effect.count) : null}
    </div>
  );
}

function Actions({ form, id, onClose }: { form: FormState; id: string; onClose: () => void }) {
  const { busy, effect } = form;
  const isMerge = Boolean(effect?.other);
  return (
    <>
      <Button variant="tertiary" disabled={busy} onClick={onClose}>
        {C.cancel}
      </Button>
      <Button type="submit" form={id} loading={busy} busyLabel={isMerge ? C.merging : C.renaming}>
        {isMerge ? C.merge : C.rename}
      </Button>
    </>
  );
}

function CategoryName({ form }: { form: FormState }): JSX.Element {
  return (
    <>
      <TextField
        ref={form.field}
        label={C.name}
        maxLength={MAX_CATEGORY_LENGTH}
        autoComplete="off"
        value={form.name}
        error={form.error}
        readOnly={form.busy}
        onChange={(event) => form.type(event.target.value)}
      />
      <p>{C.scope}</p>
      <p>{C.assigned}</p>
    </>
  );
}

/** Another name for a category. When it is in use, it says that the two become one. */
export function RenameCategoryDialog(props: RenameCategoryDialogProps): JSX.Element {
  const { category, onClose } = props;
  const form = useRenameForm(props);
  const id = useId();
  const busyText = form.effect?.other ? C.merging : C.renaming;
  return (
    <Dialog
      open
      title={renameTitle(category)}
      busy={form.busy}
      onClose={onClose}
      initialFocus={form.field}
      actions={<Actions {...{ form, id, onClose }} />}
    >
      <Form
        id={id}
        noValidate
        data-in-dialog
        onSubmit={(event) => {
          event.preventDefault();
          form.submit();
        }}
      >
        <CategoryName form={form} />
        <Effect effect={form.effect} />
        <Problem text={form.problem} />
        <VisuallyHidden role="status">{form.busy ? busyText : ''}</VisuallyHidden>
      </Form>
    </Dialog>
  );
}
