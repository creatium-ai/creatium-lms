'use client';

import { SKILL_NAME_MAX, type Skill } from '@open-lms/contracts';
import { Button, Dialog, TextField } from '@open-lms/maker-ui';
import { useId, useRef, useState, type FormEvent, type JSX } from 'react';
import type { ApiFailure } from '../../../../_api/admin-call';
import { saveSkillAction } from '../_actions/skill';

interface EditorProps {
  skill: Skill | null;
  close: () => void;
  saved: (skill: Skill) => void;
}

const UNCONFIRMED = 'We could not confirm the change. Check the list before trying again.';

function problem(answer: ApiFailure): string {
  switch (answer.kind) {
    case 'conflict':
      return answer.companyLimit?.message ?? 'A skill with this name already exists.';
    case 'invalid':
      return 'Use a single line for the skill name.';
    case 'forbidden':
    case 'account':
    case 'signed_out':
      return 'You no longer have access. Refresh the page.';
    case 'not_found':
      return 'This skill is no longer available. Refresh the page.';
    default:
      return UNCONFIRMED;
  }
}

function useSkillEditor({ skill, saved }: EditorProps) {
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(skill?.name ?? '');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const unchanged = !name.trim() || name.trim() === skill?.name;

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (unchanged || busy) {
      return;
    }
    setBusy(true);
    try {
      const answer = await saveSkillAction(skill?.id ?? null, name.trim());
      if (answer.ok) {
        saved(answer.data);
        return;
      }
      setError(problem(answer));
    } catch {
      setError(UNCONFIRMED);
    }
    setBusy(false);
    input.current?.focus();
  }

  const edit = (value: string): void => {
    setName(value);
    setError(undefined);
  };
  return { input, name, edit, busy, unchanged, error, submit };
}

export function SkillEditor(props: EditorProps): JSX.Element {
  const form = useId();
  const { skill, close } = props;
  const { input, name, edit, busy, unchanged, error, submit } = useSkillEditor(props);
  return (
    <Dialog
      open
      title={skill ? 'Rename skill' : 'Add skill'}
      busy={busy}
      onClose={close}
      actions={
        <>
          <Button variant="tertiary" disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button form={form} type="submit" disabled={unchanged} loading={busy}>
            {skill ? 'Save' : 'Add skill'}
          </Button>
        </>
      }
    >
      <form id={form} onSubmit={(event) => void submit(event)}>
        <TextField
          ref={input}
          label="Skill name"
          maxLength={SKILL_NAME_MAX}
          value={name}
          readOnly={busy}
          error={error}
          onChange={(event) => edit(event.target.value)}
        />
      </form>
    </Dialog>
  );
}
