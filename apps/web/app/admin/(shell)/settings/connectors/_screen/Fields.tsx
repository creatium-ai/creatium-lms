'use client';

import type { ConnectorAppBody } from '@open-lms/contracts';
import { Button, CopyButton, TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ActionLink, VisuallyHidden } from '../../../../_ui/parts';
import { guideTo, otherAppText, type OwnApp } from './own-app';
import type { Source } from './sources';
import * as S from './styles';

interface FieldsProps {
  value: ConnectorAppBody;
  source: Source;
  own: OwnApp | null;
  /** What is typed while it is being saved would be lost. */
  disabled: boolean;
  onChange: (value: ConnectorAppBody) => void;
}

/** What to open and copy to make the app. */
function AtProvider({ source, own }: Pick<FieldsProps, 'source' | 'own'>): JSX.Element {
  return (
    <S.Steps>
      {own === null ? null : (
        <Button
          variant="secondary"
          onClick={() => window.open(own.href, '_blank', 'noopener,noreferrer')}
        >
          Open {own.at}
        </Button>
      )}
      {own?.filled ? null : <CopyButton text={source.returnUrl} label="Copy address" />}
      <ActionLink href={guideTo(source)} target="_blank" rel="noopener noreferrer">
        Steps for {source.name}
        <VisuallyHidden> (opens in a new tab)</VisuallyHidden>
      </ActionLink>
    </S.Steps>
  );
}

export function AppFields(props: FieldsProps): JSX.Element {
  const { source, own, value, disabled, onChange } = props;
  return (
    <>
      <AtProvider source={source} own={own} />
      <TextField
        label="Client ID"
        placeholder="Paste the client ID"
        hint={otherAppText(source, value.clientId)}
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
