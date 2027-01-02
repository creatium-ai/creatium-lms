'use client';

import { PRIOR_LEARNING_LIMITS } from '@open-lms/contracts';
import { Button, Dialog, Notice, TextField } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import { FORM, PRIOR } from './copy';
import { ProofFile } from './ProofFile';
import { Fields } from './styles';
import { useAdd, type Added, type Field } from './use-add';

const TEXTS = ['title', 'issuer'] as const;
const DATES = ['issuedOn', 'expiresOn'] as const;
const PLACEHOLDER = { title: FORM.titlePlaceholder, issuer: FORM.issuerPlaceholder } as const;

type Form = ReturnType<typeof useAdd>;

function Inputs({ form }: { form: Form }): JSX.Element {
  const { draft, wrong, change, busy } = form;
  const shared = (field: Field) => ({
    label: FORM[field],
    value: draft[field],
    error: wrong[field],
    disabled: busy,
    onChange: (event: { target: { value: string } }) => change(field, event.target.value),
  });
  return (
    <>
      {TEXTS.map((field) => (
        <TextField
          key={field}
          {...shared(field)}
          placeholder={PLACEHOLDER[field]}
          maxLength={PRIOR_LEARNING_LIMITS.text}
          autoComplete="off"
        />
      ))}
      {DATES.map((field) => (
        <TextField key={field} {...shared(field)} type="date" />
      ))}
      <TextField
        {...shared('link')}
        type="url"
        placeholder={FORM.linkPlaceholder}
        autoComplete="off"
      />
    </>
  );
}

interface AddDialogProps {
  onAdded: Added;
  onClose: () => void;
}

/** One more certificate from elsewhere, with a link or a file to look at. */
export function AddDialog({ onAdded, onClose }: AddDialogProps): JSX.Element {
  const id = useId();
  const form = useAdd(onAdded);
  const { busy, problem } = form;
  return (
    <Dialog
      open
      size="form"
      title={PRIOR.add}
      busy={busy}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {PRIOR.cancel}
          </Button>
          <Button type="submit" form={id} loading={busy} busyLabel={PRIOR.saving}>
            {PRIOR.save}
          </Button>
        </>
      }
    >
      <Fields id={id} noValidate onSubmit={form.submit}>
        <Inputs form={form} />
        <ProofFile
          label={FORM.file}
          file={form.file}
          onChange={form.setFile}
          disabled={busy}
          error={form.lacksProof ? FORM.noProof : undefined}
        />
        {problem === null ? null : (
          <Notice tone="warning" role="alert">
            {problem}
          </Notice>
        )}
      </Fields>
    </Dialog>
  );
}
