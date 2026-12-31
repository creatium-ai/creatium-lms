'use client';

import { styled } from '@mui/material/styles';
import type { CourseCertificateSettings } from '@open-lms/contracts';
import { Button, Select, Switch } from '@open-lms/maker-ui';
import { useId, useState, type JSX } from 'react';
import { PanelCard } from '../_course/panel-styles';
import { AwardPreview, type PreviewDetails } from './AwardPreview';
import { choicesFor, different, draftOf, policyOf, type Draft, type SavePolicy } from './policy';

const Body = styled(PanelCard)(({ theme }) => ({
  '&&': {
    borderRadius: theme.maker.corner.container,
    boxShadow: 'none',
    padding: theme.maker.space.lg,
    display: 'grid',
    gap: theme.maker.space.md,
    [theme.breakpoints.down('sm')]: { padding: theme.maker.space.md },
  },
  '& h2': { ...theme.typography.cardTitle, color: theme.maker.text.primary, margin: 0 },
  '& p': { ...theme.typography.bodySm, color: theme.maker.text.secondary, margin: 0 },
  '& [role="alert"]': { color: theme.maker.status.error.fg },
}));

const Line = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: theme.maker.space.sm,
  '& h2': { marginInlineEnd: 'auto' },
}));
const Choices = styled(Line)(({ theme }) => ({
  alignItems: 'flex-end',
  '& > :first-child': { flex: '1 1 auto', minWidth: 0 },
  [theme.breakpoints.down('sm')]: { '& > :first-child': { flexBasis: '100%' } },
}));

interface Props {
  courseId: string;
  initial: CourseCertificateSettings;
  details: PreviewDetails;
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
    if (saving || !different(saved, next)) {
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

    changed: different(saved, next),
    cancel: () => edit(draftOf(saved)),
  };
}

type State = ReturnType<typeof useCertificatePolicy>;

function SaveChanges({ saving, cancel, submit }: State) {
  return (
    <>
      <p>Changes apply only to future completions.</p>
      <Line>
        <Button type="button" onClick={() => void submit()} loading={saving} busyLabel="Saving…">
          Save changes
        </Button>
        <Button type="button" variant="tertiary" disabled={saving} onClick={cancel}>
          Cancel
        </Button>
      </Line>
    </>
  );
}

function Term({ state, details }: { state: State; details: PreviewDetails }) {
  const { draft, edit, saving } = state;
  return (
    <Choices>
      <Select
        label="Valid for"
        options={choicesFor(draft.term)}
        value={String(draft.term ?? 'never')}
        disabled={saving}
        onChange={(value) => edit({ term: value === 'never' ? null : Number(value) })}
      />
      <AwardPreview term={draft.term} details={details} />
    </Choices>
  );
}

export function CertificateSettings(props: Props): JSX.Element {
  const title = useId();
  const state = useCertificatePolicy(props);
  const { draft, edit, saving, changed, outcome } = state;
  return (
    <Body role="group" aria-labelledby={title}>
      <Line>
        <h2 id={title}>Certificate</h2>
        <Switch
          aria-label="Issue certificates"
          disabled={saving}
          checked={draft.enabled}
          onChange={(enabled) => edit({ enabled })}
        />
      </Line>
      {draft.enabled ? <Term state={state} details={props.details} /> : null}
      {changed ? <SaveChanges {...state} /> : null}
      {response(outcome)}
    </Body>
  );
}
