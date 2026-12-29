'use client';

import { styled } from '@mui/material/styles';
import {
  DEFAULT_LEARNER_FIELDS,
  LEARNER_FIELD_LABELS,
  LearnerFileField,
} from '@open-lms/contracts';
import { Button, Checkbox, Dialog } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { MIN_TOUCH_TARGET } from '../../../_ui/touch';

const Fields = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.xxs,
  [theme.breakpoints.down('sm')]: { gridAutoRows: MIN_TOUCH_TARGET },
}));

interface ExportFieldsProps {
  fields?: readonly LearnerFileField[];
  onApply: (fields?: readonly LearnerFileField[]) => void;
  disabled: boolean;
}

const all = LearnerFileField.options;

interface ChoicesProps {
  chosen: readonly LearnerFileField[];
  onChange: (fields: readonly LearnerFileField[]) => void;
}

function Choices({ chosen, onChange }: ChoicesProps): JSX.Element {
  const toggle = (field: LearnerFileField, checked: boolean) => {
    onChange(all.filter((key) => (key === field ? checked : chosen.includes(key))));
  };
  return (
    <>
      <div>
        <Button variant="tertiary" size="sm" onClick={() => onChange(DEFAULT_LEARNER_FIELDS)}>
          Use defaults
        </Button>
        <Button variant="tertiary" size="sm" onClick={() => onChange(chosen.length ? [] : all)}>
          {chosen.length ? 'Clear all' : 'Select all'}
        </Button>
      </div>
      <Fields>
        {all.map((field) => (
          <Checkbox
            key={field}
            row
            label={LEARNER_FIELD_LABELS[field]}
            checked={chosen.includes(field)}
            onChange={(checked) => toggle(field, checked)}
          />
        ))}
      </Fields>
    </>
  );
}

export function ExportFields({ fields, onApply, disabled }: ExportFieldsProps): JSX.Element {
  const [draft, setDraft] = useState<readonly LearnerFileField[] | null>(null);
  const chosen = draft ?? fields ?? DEFAULT_LEARNER_FIELDS;
  const close = () => setDraft(null);
  const apply = () => {
    onApply(chosen.join(',') === DEFAULT_LEARNER_FIELDS.join(',') ? undefined : chosen);
    close();
  };
  return (
    <>
      <Button
        variant="tertiary"
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => setDraft(chosen)}
      >
        {fields ? `CSV columns (${fields.length})` : 'CSV columns'}
      </Button>
      <Dialog
        open={draft !== null}
        onClose={close}
        title="Choose CSV columns"
        size="sm"
        actions={
          <>
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button disabled={chosen.length === 0} onClick={apply}>
              Apply
            </Button>
          </>
        }
      >
        <Choices chosen={chosen} onChange={setDraft} />
      </Dialog>
    </>
  );
}
