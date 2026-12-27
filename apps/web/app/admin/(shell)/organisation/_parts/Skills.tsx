'use client';

import { SKILL_NAME_MAX, type Skill } from '@open-lms/contracts';
import { Button, Dialog, RowList, Spinner, TextField } from '@open-lms/maker-ui';
import { useId, useRef, useState, type FormEvent, type JSX } from 'react';
import type { ApiFailure } from '../../../../_api/admin-call';
import { saveSkillAction } from '../_actions/skill';
import { usePages } from '../_data/usePages';
import { Quiet, Typed } from '../_tree/styles';
import { LineCard, NoPeople, Row } from '../_unit/styles';
import { Fold } from './Fold';
import { ListEnd } from './ListEnd';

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

function SkillEditor(props: EditorProps): JSX.Element {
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

function skillRow(skill: Skill, rename: (skill: Skill) => void) {
  return {
    key: skill.id,
    title: skill.name,
    value: (
      <Button
        variant="tertiary"
        size="sm"
        aria-label={`Rename ${skill.name}`}
        onClick={() => rename(skill)}
      >
        Rename
      </Button>
    ),
  };
}

function SkillRows(): JSX.Element {
  const pages = usePages<Skill>({ view: 'skills' });
  const list = useRef<HTMLUListElement>(null);
  const [editing, setEditing] = useState<Skill | null>();
  const [message, setMessage] = useState('');
  const empty = pages.items.length === 0;
  return (
    <>
      <Row>
        <Button variant="secondary" onClick={() => setEditing(null)}>
          Add skill
        </Button>
        <Typed role="status">
          <Quiet>{message}</Quiet>
        </Typed>
      </Row>
      {empty && pages.status === 'loading' ? <Spinner label="Loading skills" /> : null}
      {empty && pages.status === 'loaded' ? <NoPeople>No skills yet.</NoPeople> : null}
      <RowList
        ref={list}
        aria-label="Company skills"
        items={pages.items.map((skill) => skillRow(skill, setEditing))}
      />
      <ListEnd pages={pages} moreLabel="Show more skills" list={list} />
      {editing !== undefined ? (
        <SkillEditor
          skill={editing}
          close={() => setEditing(undefined)}
          saved={(skill) => {
            setEditing(undefined);
            setMessage(editing ? `Renamed to ${skill.name}.` : `Added ${skill.name}.`);
            pages.again();
          }}
        />
      ) : null}
    </>
  );
}

export function Skills(): JSX.Element {
  return (
    <LineCard aria-label="Skills">
      <Fold title="Skills" mountOnOpen>
        <SkillRows />
      </Fold>
    </LineCard>
  );
}
