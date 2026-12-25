'use client';

import type { ConnectorAppBody } from '@open-lms/contracts';
import { Button, CopyButton, TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { OwnApp } from './own-app';
import * as S from './styles';

interface FieldsProps {
  value: ConnectorAppBody;
  returnUrl: string;
  own: OwnApp | null;
  /** What is typed while it is being saved would be lost. */
  disabled: boolean;
  onChange: (value: ConnectorAppBody) => void;
}

export function AppFields(props: FieldsProps): JSX.Element {
  const { returnUrl, own, value, disabled, onChange } = props;
  return (
    <>
      <S.Steps>
        {own === null ? null : (
          <Button
            variant="secondary"
            onClick={() => window.open(own.href, '_blank', 'noopener,noreferrer')}
          >
            Open {own.at}
          </Button>
        )}
        {own?.filled ? null : <CopyButton text={returnUrl} label="Copy address" />}
      </S.Steps>
      <TextField
        label="Client ID"
        placeholder="Paste the client ID"
        value={value.clientId}
        disabled={disabled}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => onChange({ ...value, clientId: event.target.value })}
      />
      <TextField
        label="Client secret"
        placeholder="Paste the client secret"
        type="password"
        hint="It is stored encrypted and never shown again."
        value={value.clientSecret}
        disabled={disabled}
        autoComplete="new-password"
        onChange={(event) => onChange({ ...value, clientSecret: event.target.value })}
      />
    </>
  );
}
