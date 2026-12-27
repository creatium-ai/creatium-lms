'use client';

import { styled } from '@mui/material/styles';
import type { CourseCertificateSettings } from '@open-lms/contracts';
import { Button, RadioGroup, Switch, TextField } from '@open-lms/maker-ui';
import { useId, useState, type JSX } from 'react';
import { PanelCard, CardTitle, Head, About } from '../_course/panel-styles';
import { different, draftOf, policyOf, type Draft, type SavePolicy } from './policy';

const Body = styled('form')(({ theme }) => ({
  display: 'grid',
  gap: 18,
  '& p': { margin: 0 },
  '& [role="alert"]': { ...theme.typography.body, color: theme.palette.error.main },
  '& [role="status"]': { ...theme.typography.body, color: theme.maker.text.secondary },
}));

const Buttons = styled('div')({ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' });
const Term = styled('div')({ maxWidth: 220, minWidth: 0 });
const OPTIONS = [
  { value: 'never', label: 'Never expires' },
  { value: 'months', label: 'Expires after a set number of months' },
];

interface Props {
  courseId: string;
  initial: CourseCertificateSettings;
  save: SavePolicy;
}

type Outcome = 'saving' | 'saved' | 'failed' | 'conflict' | null;

function response(outcome: Outcome) {
  if (outcome === 'conflict') {
    return (
      <p role="alert">Someone else changed these settings. Reload the page to see their changes.</p>
    );
  }
  if (outcome === 'failed') {
    return <p role="alert">We couldn’t confirm the change. Try saving again.</p>;
  }
  return outcome === 'saved' ? <p role="status">Certificate settings saved.</p> : null;
}

function Expiry({
  draft,
  edit,
  saving,
}: {
  draft: Draft;
  edit: (change: Partial<Draft>) => void;
  saving: boolean;
}) {
  return (
    <>
      <RadioGroup
        label="Expiry"
        options={OPTIONS}
        disabled={saving}
        value={draft.expires ? 'months' : 'never'}
        onChange={(choice) => edit({ expires: choice === 'months' })}
      />
      {draft.expires ? (
        <Term>
          <TextField
            label="Months"
            inputMode="numeric"
            type="text"
            disabled={saving}
            value={draft.months}
            onChange={(e) => edit({ months: e.target.value })}
            error={policyOf(draft) === null ? 'Enter a whole number from 1 to 120.' : undefined}
          />
        </Term>
      ) : null}
    </>
  );
}

function useCertificatePolicy({ courseId, initial, save }: Props) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(() => draftOf(initial));
  const [outcome, setOutcome] = useState<Outcome>(null);
  const saving = outcome === 'saving';
  const next = policyOf(draft);
  function edit(change: Partial<Draft>) {
    setOutcome(null);
    setDraft({ ...draft, ...change });
  }
  async function submit() {
    if (saving || !next || !different(saved, next)) {
      return;
    }
    setOutcome('saving');
    try {
      const result = await save(courseId, { settings: next, was: saved });
      if (result.kind === 'saved') {
        setSaved(result.settings);
        setDraft(draftOf(result.settings));
      }
      setOutcome(result.kind);
    } catch {
      setOutcome('failed');
    }
  }

  return {
    draft,
    edit,
    submit,
    outcome,
    saving,
    invalid: !next,
    changed: different(saved, next),
    cancel: () => edit(draftOf(saved)),
  };
}

type State = ReturnType<typeof useCertificatePolicy>;

function SaveChanges({ saving, invalid, cancel }: State) {
  return (
    <>
      <About>Changes apply to future completions. Existing certificates stay the same.</About>
      <Buttons>
        <Button type="submit" loading={saving} busyLabel="Saving…" disabled={invalid}>
          Save changes
        </Button>
        <Button type="button" variant="tertiary" disabled={saving} onClick={cancel}>
          Cancel
        </Button>
      </Buttons>
    </>
  );
}

export function CertificateSettings(props: Props): JSX.Element {
  const title = useId();
  const state = useCertificatePolicy(props);
  const { draft, edit, saving, changed, outcome, submit } = state;
  return (
    <PanelCard role="group" aria-labelledby={title}>
      <Head>
        <CardTitle id={title}>Certificates</CardTitle>
        <Switch
          aria-label="Issue certificates"
          disabled={saving}
          checked={draft.enabled}
          onChange={(enabled) => edit({ enabled })}
        />
      </Head>
      <Body
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <About>Give learners a certificate when they finish this course.</About>
        {draft.enabled ? <Expiry draft={draft} edit={edit} saving={saving} /> : null}
        {changed ? <SaveChanges {...state} /> : null}
        {response(outcome)}
      </Body>
    </PanelCard>
  );
}
