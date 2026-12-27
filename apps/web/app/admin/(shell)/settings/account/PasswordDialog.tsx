'use client';

import { MyPasswordBody, type MySignIn } from '@open-lms/contracts';
import { Button, Dialog, Notice } from '@open-lms/maker-ui';
import { useId, useRef, useState, type FormEvent, type JSX, type RefObject } from 'react';
import { NewPassword } from '../../../../_ui/NewPassword';
import { PASSWORD_PROBLEMS } from '../../../../invite/_ui/copy';
import { Form } from '../sign-in/_screen/styles';
import { savePasswordAction } from './actions';
import { AgainDialog } from './AgainDialog';
import { COPY as C, SAVE_PROBLEMS } from './copy';
import { useChange } from './use-change';

export interface ChangeDialogProps {
  /** Whether the person signed in a moment ago. */
  fresh: boolean;
  againHref: string;
  /** The form can open by itself, and a change can take the button away that opened it. */
  returnFocus: RefObject<HTMLElement | null>;
  onClose: () => void;
  onSaved: (signIn: MySignIn) => void;
}

function usePasswordForm({ fresh, onSaved }: ChangeDialogProps) {
  const field = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState('');
  const [short, setShort] = useState(false);
  const { busy, problem, setProblem, send } = useChange(fresh, onSaved);
  const type = (next: string) => {
    setTyped(next);
    setShort(false);
    setProblem(null);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const body = MyPasswordBody.safeParse({ password: typed });
    setShort(!body.success);
    if (body.success) {
      void send(() => savePasswordAction(body.data));
    } else {
      field.current?.focus();
    }
  };
  const refused = problem === 'password' ? SAVE_PROBLEMS.password : undefined;
  return {
    field,
    typed,
    busy,
    problem,
    type,
    submit,
    error: short ? PASSWORD_PROBLEMS.short : refused,
  };
}

/** One field. The old password is not asked for: a fresh sign-in is. */
export function PasswordDialog(props: ChangeDialogProps & { title: string }): JSX.Element {
  const id = useId();
  const { title, againHref, returnFocus, onClose } = props;
  const { field, typed, busy, problem, type, submit, error } = usePasswordForm(props);
  if (problem === 'sign_in_again') {
    return <AgainDialog href={againHref} onClose={onClose} />;
  }
  const actions = (
    <>
      <Button variant="secondary" disabled={busy} onClick={onClose}>
        {C.cancel}
      </Button>
      <Button type="submit" form={id} loading={busy} busyLabel={C.saving}>
        {C.save}
      </Button>
    </>
  );
  const dialog = { title, busy, onClose, actions, initialFocus: field, returnFocus };
  return (
    <Dialog open size="sm" phone="sheet" {...dialog}>
      <Form id={id} method="post" noValidate onSubmit={submit}>
        <NewPassword
          ref={field}
          value={typed}
          readOnly={busy}
          error={error}
          alerts
          onChange={type}
        />
        {problem && problem !== 'password' ? (
          <Notice tone="warning" role="alert">
            {SAVE_PROBLEMS[problem]}
          </Notice>
        ) : null}
      </Form>
    </Dialog>
  );
}
