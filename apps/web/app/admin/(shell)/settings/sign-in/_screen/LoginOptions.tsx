'use client';
import { styled } from '@mui/material/styles';
import type { SignInSettings } from '@open-lms/contracts';
import {
  ConfirmDialog,
  InboxIcon,
  KeyIcon,
  UsersIcon,
  ShieldIcon,
  Lozenge,
  Switch,
  SectionCard,
} from '@open-lms/maker-ui';
import { useId } from 'react';
import { GoogleMark } from '../../../../_entry/GoogleMark';
import { confirmationCopy, LABELS, NOTES, METHODS, ERRORS, type Option } from '../_copy/options';
import { ConnectionHelp } from './ConnectionHelp';
import * as S from './styles';
import { usePolicy } from './usePolicy';

const icons = {
  emailCode: InboxIcon,
  password: KeyIcon,
  google: GoogleMark,
  sso: UsersIcon,
  adminMfa: ShieldIcon,
};
const Details = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.maker.space.md,
  minWidth: 0,
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
  overflowWrap: 'anywhere',
}));
const Tile = styled('span')(({ theme }) => ({
  display: 'grid',
  placeItems: 'center',
  flexShrink: 0,
  padding: theme.maker.space.sm,
  borderRadius: theme.maker.corner.controlLg,
  background: theme.maker.surface.inset,
  color: theme.maker.text.primary,
}));
const Actions = styled(S.RowActions)({ alignItems: 'center' });
const ConnectionBadge = styled(Lozenge)(({ theme }) => ({
  '&&': {
    height: theme.maker.space.xxs * 5,
    paddingInline: theme.maker.space.xxs * 1.5,
    letterSpacing: '0.05em',
  },
}));
type Policy = ReturnType<typeof usePolicy>;

type RowProps = { method: Option; state: Policy };
function providerOf(method: Option) {
  return method === 'password' || method === 'adminMfa' ? null : method;
}

function Description({
  method,
  state,
  id,
  ready,
  required,
}: RowProps & { id: string; ready: boolean; required: boolean }) {
  const Icon = icons[method];
  const { failure } = state;
  const provider = providerOf(method);
  return (
    <Details>
      <Tile aria-hidden="true">
        <Icon />
      </Tile>
      <S.TokenText>
        <S.NameLine>
          <S.Name>{LABELS[method]}</S.Name>
          {provider ? (
            <ConnectionBadge tone={ready ? 'success' : 'neutral'}>
              {ready ? 'Connected' : 'Not connected'}
            </ConnectionBadge>
          ) : null}
          {required ? <Lozenge>Required by server</Lozenge> : null}
        </S.NameLine>
        <div id={id}>
          {NOTES[method]}
          {provider && !ready ? (
            <>
              {' '}
              · <ConnectionHelp method={provider} />
            </>
          ) : null}
        </div>
        {failure?.key === method ? <div role="alert">{ERRORS[failure.reason]}</div> : null}
      </S.TokenText>
    </Details>
  );
}
function OptionRow({ method, state }: RowProps) {
  const { current, pending, change } = state;
  const id = useId();

  const provider = providerOf(method);
  const ready = !provider || current.available[provider];
  const required = method === 'adminMfa' && current.mfaRequired;
  const checked = required || current[method];
  const label = checked ? 'On' : 'Off';
  return (
    <S.Row>
      <Description method={method} state={state} id={id} ready={ready} required={required} />
      <Actions>
        <S.Term aria-live="polite">{pending === method ? 'Saving…' : label}</S.Term>
        <Switch
          aria-label={LABELS[method]}
          aria-describedby={id}
          checked={checked}
          disabled={!ready || required || !current.editable}
          aria-disabled={pending !== null || undefined}
          onChange={(next) => void change(method, next)}
        />
      </Actions>
    </S.Row>
  );
}

export function LoginOptions({ settings }: { settings: SignInSettings }) {
  const state = usePolicy(settings);
  return (
    <>
      <SectionCard
        title="Login options"
        description="Choose how learners and admins sign in. You can turn on more than one."
      >
        <S.WideRows>
          {METHODS.map((method) => (
            <OptionRow key={method} method={method} state={state} />
          ))}
        </S.WideRows>
      </SectionCard>
      <SectionCard title="Extra step for admins" description="Learners skip this step.">
        <S.WideRows>
          <OptionRow method="adminMfa" state={state} />
        </S.WideRows>
      </SectionCard>
      {state.confirmation ? (
        <ConfirmDialog
          open
          tone="danger"
          loading={state.pending !== null}
          onClose={state.cancel}
          onConfirm={state.confirm}
          {...confirmationCopy(state.confirmation.key, state.current)}
        />
      ) : null}
    </>
  );
}
