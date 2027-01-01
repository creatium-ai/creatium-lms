import { COURSE_GROUP_LIMITS } from '@open-lms/contracts';
import { Button, ConfirmDialog, Dialog, Notice, TextField } from '@open-lms/maker-ui';
import { useId, useState, type JSX, type ReactNode, type RefObject } from 'react';
import type { useSending } from './useSending';
import { deleteTitle, GROUPS_COPY as C } from './groups-copy';
import * as S from './styles';

export interface StepProps {
  courseId: string;
  /** The button on the page that opened all this. */
  opener: RefObject<HTMLButtonElement | null>;
  onBack: () => void;
  onClose: () => void;
  /** Something was saved: back to the list, which says so. */
  onDone: (words: string) => void;
}

interface NameProps {
  value: string;
  placeholder: string;
  error?: string;
  disabled: boolean;
  onChange: (name: string) => void;
}

export const NameField = ({ onChange, ...field }: NameProps): JSX.Element => (
  <TextField
    {...field}
    label={C.name}
    maxLength={COURSE_GROUP_LIMITS.name}
    autoComplete="off"
    onChange={(event) => onChange(event.target.value)}
  />
);

/** Why the last try was not saved. */
export const Problem = ({ text }: { text: string | null }): JSX.Element | null =>
  text === null ? null : (
    <Notice tone="warning" role="alert">
      {text}
    </Notice>
  );

/** Deleting is asked about once more. */
function Delete({ name, label, body, onDelete, busy }: DeleteProps & { busy: boolean }) {
  const [asking, ask] = useState(false);
  const confirm = () => {
    ask(false);
    onDelete();
  };
  return (
    <>
      <Button size="sm" variant="tertiary" edge="start" disabled={busy} onClick={() => ask(true)}>
        {label}
      </Button>
      <ConfirmDialog
        open={asking}
        onClose={() => ask(false)}
        onConfirm={confirm}
        title={deleteTitle(name)}
        message={body}
        confirmLabel={label}
        tone="danger"
      />
    </>
  );
}

interface DeleteProps {
  name: string;
  label: string;
  body: string;
  onDelete: () => void;
}

export interface GroupDialogProps extends Pick<StepProps, 'opener' | 'onBack' | 'onClose'> {
  title: string;
  sending: ReturnType<typeof useSending>;
  /** Left out for what is not made yet. */
  deletes?: DeleteProps;
  save?: string;
  onSave: () => void;
  children: ReactNode;
}

interface ActionsProps extends Pick<StepProps, 'onBack'> {
  /** The id of the form that the second one saves. */
  form: string;
  save: string;
  busy: boolean;
}

const Actions = ({ form, save, busy, onBack }: ActionsProps): JSX.Element => (
  <>
    <Button variant="tertiary" disabled={busy} onClick={onBack}>
      {C.back}
    </Button>
    <Button type="submit" form={form} loading={busy}>
      {save}
    </Button>
  </>
);

/** One step of the groups of a course: a form, with the way back beside saving it. */
export function GroupDialog(props: GroupDialogProps): JSX.Element {
  const { title, sending, deletes, save = C.save, onSave, children } = props;
  const { busy, problem } = sending;
  const id = useId();
  return (
    <Dialog
      open
      size="form"
      title={title}
      busy={busy}
      onClose={props.onClose}
      returnFocus={props.opener}
      actions={<Actions form={id} save={save} busy={busy} onBack={props.onBack} />}
    >
      <S.Form
        id={id}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSave();
        }}
      >
        <Problem text={problem} />
        {children}
        {deletes ? (
          <div>
            <Delete {...deletes} busy={busy} />
          </div>
        ) : null}
      </S.Form>
    </Dialog>
  );
}
