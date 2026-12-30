'use client';

import { Button, TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { LocalDate } from '../../../../../(learner)/_courses/LocalDate';
import type { AiField } from './change';
import * as C from './copy';
import { Row, SavedKey, Stack } from './styles';
import type { ProviderForm } from './useProviderForm';

const errorOf = ({ answer, shown }: ProviderForm, field: AiField): string | undefined =>
  answer?.kind === 'invalid' && answer.fields.includes(field)
    ? C.fieldError(field, shown.provider, answer.feedback)
    : undefined;

function KeyField({ form }: { form: ProviderForm }): JSX.Element {
  const { shown, values } = form;
  return (
    <TextField
      type="password"
      label={shown.key ? 'New API key' : 'API key'}
      placeholder="Paste the key"
      hint={`From your ${C.nameOf(shown.provider)} account. It is encrypted, and never shown again.`}
      error={errorOf(form, 'key')}
      // Password managers skip it too: it is not this person's password.
      autoComplete="off"
      data-1p-ignore=""
      data-lpignore="true"
      spellCheck={false}
      readOnly={form.doing !== null}
      value={values.key}
      onChange={(event) => form.type('key', event.target.value)}
    />
  );
}

/** That a key is saved, and the ways to change that. */
export function SavedKeyRow({
  form,
  locked,
  onRemove,
}: {
  form: ProviderForm;
  locked: boolean;
  onRemove: () => void;
}): JSX.Element | null {
  const { key } = form.shown;
  if (!key) {
    return null;
  }
  return (
    <Row>
      <SavedKey>
        <strong>{C.savedText(key)}</strong>
        {key.unreadable ? (
          <span>{C.LOST_KEY}</span>
        ) : (
          <span>
            Changed <LocalDate iso={key.changedAt} dayFirst /> {C.changedByText(key)}
          </span>
        )}
      </SavedKey>
      <Row>
        {locked || form.keyOpen ? null : (
          <Button variant="secondary" onClick={() => form.replace(true)}>
            Replace
          </Button>
        )}
        <Button variant="tertiary" disabled={form.doing !== null} onClick={onRemove}>
          Remove key
        </Button>
      </Row>
    </Row>
  );
}

/** The model, the key while there is none or it is replaced, and Azure's address. */
export function ProviderFields({ form }: { form: ProviderForm }): JSX.Element {
  const { shown, values } = form;
  const azure = shown.provider === 'azure_openai';
  return (
    <Stack>
      {azure ? (
        <TextField
          type="url"
          label="Azure endpoint"
          placeholder="https://your-resource.openai.azure.com"
          error={errorOf(form, 'endpoint')}
          autoComplete="off"
          readOnly={form.doing !== null}
          value={values.endpoint}
          onChange={(event) => form.type('endpoint', event.target.value)}
        />
      ) : null}
      {form.keyOpen ? <KeyField form={form} /> : null}
      <TextField
        label={azure ? 'Deployment name' : 'Model'}
        placeholder={azure ? 'my-deployment' : 'Model name'}
        hint={azure ? 'The name you gave the model in Azure.' : 'You can use another model here.'}
        error={errorOf(form, 'model')}
        autoComplete="off"
        spellCheck={false}
        readOnly={form.doing !== null}
        value={values.model}
        onChange={(event) => form.type('model', event.target.value)}
      />
    </Stack>
  );
}
