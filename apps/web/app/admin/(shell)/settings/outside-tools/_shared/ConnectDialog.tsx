'use client';

import type { LtiOtherLms } from '@open-lms/contracts';
import { Checkbox, TextField } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { Soft } from '../_screen/styles';
import { connectOtherLmsAction } from './actions';
import type { SharedResult } from './changes';
import * as C from './copy';
import { FormDialog } from './FormDialog';
import type { SharedDialogProps } from './RemoveShared';

const MAX_LENGTH = 2048;
const EMPTY: LtiOtherLms = {
  issuer: '',
  clientId: '',
  deploymentId: '',
  authenticationUrl: '',
  tokenUrl: '',
  jwksUrl: '',
};

interface FieldsProps {
  values: LtiOtherLms;
  onChange: (values: LtiOtherLms) => void;
}

function OtherFields({ values, onChange }: FieldsProps): JSX.Element {
  return (
    <>
      {C.OTHER.map(({ field, ...copy }) => (
        <TextField
          key={field}
          {...copy}
          value={values[field]}
          maxLength={MAX_LENGTH}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          onChange={(event) => onChange({ ...values, [field]: event.target.value })}
        />
      ))}
    </>
  );
}

/** What the other LMS says of itself, and whether it gets scores. */
export function ConnectDialog({ open, shared, changes, onClose }: SharedDialogProps): JSX.Element {
  const [otherLms, setOtherLms] = useState(shared.otherLms ?? EMPTY);
  const [sendScores, setSendScores] = useState(shared.sendScores);
  const [problem, setProblem] = useState<string | null>(null);
  const submit = async (): Promise<void> => {
    const input = { otherLms, sendScores, was: shared.updatedAt };
    const result = await changes.run<SharedResult>(() => connectOtherLmsAction(shared.id, input));
    if (result?.kind === 'saved') {
      changes.say({ tone: 'done', text: C.SAID.saved });
      onClose();
    } else if (result?.kind === 'invalid') {
      setProblem(C.CONNECT.invalid);
    } else if (result?.kind === 'refused') {
      setProblem(C.reasonText(result.reason, result.requestId));
    }
  };
  const form = { title: C.connectTitle(shared.name), copy: C.CONNECT, pending: changes.pending };
  return (
    <FormDialog
      open={open}
      {...form}
      problem={problem}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      <OtherFields values={otherLms} onChange={setOtherLms} />
      <Checkbox
        label={C.CONNECT.scores}
        description={C.CONNECT.scoresAbout}
        checked={sendScores}
        onChange={setSendScores}
      />
      <Soft>{C.CONNECT.ends}</Soft>
    </FormDialog>
  );
}
