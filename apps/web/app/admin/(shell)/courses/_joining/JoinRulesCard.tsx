'use client';

import type { JoinRulesEdit, JoinRulesNow } from '@open-lms/contracts';
import { styled } from '@mui/material/styles';
import { Button, RadioGroup, TextField } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { CardTitle, Head, PanelCard } from '../_course/panel-styles';
import type { RulesSaved } from './actions';
import { JOIN_COPY as C, takenText } from './copy';
import { draftOf, rulesOf, type RulesDraft } from './places';

const Body = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  '& > p': { ...theme.typography.bodySm, color: theme.maker.text.secondary, margin: 0 },
  '& > [role="alert"]': { color: theme.maker.status.error.fg },
}));

const Line = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: theme.maker.space.sm,
}));

const WAYS = [
  { value: 'self', label: C.self },
  { value: 'ask', label: C.ask, description: C.askAbout },
];

interface Props {
  courseId: string;
  initial: JoinRulesNow;
  save: (courseId: string, change: JoinRulesEdit) => Promise<RulesSaved>;
}

type Outcome = 'saving' | 'saved' | 'conflict' | 'failed' | 'wrong' | null;

function useRules({ courseId, initial, save }: Props) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(() => draftOf(initial));
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [onPage, setOnPage] = useState(initial);
  const now = draftOf(saved);
  const changed = draft.askFirst !== now.askFirst || draft.places.trim() !== now.places;
  // Read again: somebody else may have changed them. What is typed and not saved yet stays.
  if (initial !== onPage) {
    setOnPage(initial);
    setSaved(initial);
    setDraft(changed ? draft : draftOf(initial));
  }
  const edit = (change: Partial<RulesDraft>) => {
    setOutcome(null);
    setDraft({ ...draft, ...change });
  };
  const submit = async () => {
    const rules = rulesOf(draft);
    if (!rules) {
      setOutcome('wrong');
      return;
    }
    setOutcome('saving');
    const was = { askFirst: saved.askFirst, places: saved.places };
    const result = await save(courseId, { ...rules, was }).catch((): RulesSaved => ({
      kind: 'failed',
    }));
    if (result.kind === 'saved') {
      setSaved(result.rules);
      setDraft(draftOf(result.rules));
    }
    setOutcome(result.kind);
  };
  return { saved, draft, changed, outcome, edit, submit, cancel: () => edit(now) };
}

function Said({ outcome }: { outcome: Outcome }): JSX.Element | null {
  if (outcome === 'conflict' || outcome === 'failed') {
    return <p role="alert">{C[outcome]}</p>;
  }
  return outcome === 'saved' ? <p role="status">{C.saved}</p> : null;
}

interface KeepProps {
  saving: boolean;
  submit: () => Promise<void>;
  cancel: () => void;
}

function Keep({ saving, submit, cancel }: KeepProps): JSX.Element {
  return (
    <Line>
      <Button loading={saving} busyLabel={C.saving} onClick={() => void submit()}>
        {C.save}
      </Button>
      <Button variant="tertiary" disabled={saving} onClick={cancel}>
        {C.cancel}
      </Button>
    </Line>
  );
}

/** Whether people who find the course just join or ask first, and how many can have it. */
export function JoinRulesCard(props: Props): JSX.Element {
  const { saved, draft, changed, outcome, edit, submit, cancel } = useRules(props);
  const saving = outcome === 'saving';
  return (
    <PanelCard role="group" aria-label={C.card}>
      <Head>
        <CardTitle>{C.card}</CardTitle>
      </Head>
      <Body>
        <RadioGroup
          label={C.who}
          options={WAYS}
          value={draft.askFirst ? 'ask' : 'self'}
          disabled={saving}
          onChange={(way) => edit({ askFirst: way === 'ask' })}
        />
        <TextField
          label={C.places}
          placeholder={C.noLimit}
          hint={saved.places === null ? undefined : takenText(saved.taken, saved.places)}
          error={outcome === 'wrong' ? C.placesWrong : undefined}
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          value={draft.places}
          disabled={saving}
          onChange={(event) => edit({ places: event.target.value })}
        />
        {changed ? <Keep saving={saving} submit={submit} cancel={cancel} /> : null}
        <Said outcome={outcome} />
      </Body>
    </PanelCard>
  );
}
