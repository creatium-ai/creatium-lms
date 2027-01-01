'use client';

import { SKILL_PLAN_LIMITS } from '@open-lms/contracts';
import { Button, Select, TextArea } from '@open-lms/maker-ui';
import { useState, type FormEvent, type JSX } from 'react';
import { NOTE_PLACEHOLDER, PLAN } from './copy';
import type { Side, Step } from './model';
import { Fields, Row } from './styles';

const LEVELS = [1, 2, 3, 4, 5].map((level) => ({ value: String(level), label: `Level ${level}` }));

interface FormProps {
  busy: boolean;
  take: (step: Step) => void;
  /** Left out: there is nothing to go back to. */
  cancel?: () => void;
}

function Ends({ busy, ready, cancel }: Omit<FormProps, 'take'> & { ready: boolean }): JSX.Element {
  return (
    <Row>
      <Button type="submit" loading={busy} busyLabel={PLAN.sending} disabled={!ready}>
        {PLAN.send}
      </Button>
      {cancel ? (
        <Button type="button" variant="tertiary" disabled={busy} onClick={cancel}>
          {PLAN.cancel}
        </Button>
      ) : null}
    </Row>
  );
}

export function TargetForm({ busy, take, cancel }: FormProps): JSX.Element {
  const [level, setLevel] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (level !== null) {
      const said = note.trim();
      take({ step: 'target', targetLevel: Number(level), ...(said ? { note: said } : {}) });
    }
  };
  return (
    <Fields onSubmit={submit} noValidate>
      <Select
        label={PLAN.level}
        placeholder={PLAN.levelPlaceholder}
        options={LEVELS}
        value={level}
        disabled={busy}
        onChange={setLevel}
      />
      <TextArea
        label={PLAN.why}
        placeholder={PLAN.whyPlaceholder}
        value={note}
        maxLength={SKILL_PLAN_LIMITS.note}
        disabled={busy}
        rows={2}
        onChange={(event) => setNote(event.target.value)}
      />
      <Ends busy={busy} ready={level !== null} cancel={cancel} />
    </Fields>
  );
}

export function NoteForm({ busy, take, cancel, side }: FormProps & { side: Side }): JSX.Element {
  const [note, setNote] = useState('');
  const said = note.trim();
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (said) {
      take({ step: 'note', note: said });
    }
  };
  return (
    <Fields onSubmit={submit} noValidate>
      <TextArea
        label={PLAN.note}
        placeholder={NOTE_PLACEHOLDER[side]}
        value={note}
        maxLength={SKILL_PLAN_LIMITS.note}
        disabled={busy}
        rows={4}
        onChange={(event) => setNote(event.target.value)}
      />
      <Ends busy={busy} ready={said !== ''} cancel={cancel} />
    </Fields>
  );
}
