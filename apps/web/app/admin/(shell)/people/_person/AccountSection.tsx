'use client';

import type { Person } from '@open-lms/contracts';
import { ConfirmDialog } from '@open-lms/maker-ui';
import { useId, useState, type JSX } from 'react';
import { nameOf, STATUS, STATUS_COPY } from '../_copy/people';
import { REASON_COPY } from '../_copy/reasons';
import { ActionMessage } from './ActionMessage';
import { DownloadData } from './DownloadData';
import * as L from './layout';
import type { Abilities } from './rules';
import * as S from './styles';
import type { PersonChanges } from './usePersonChanges';

interface Ask {
  kind: 'deactivate' | 'reactivate';
  button: string;
  /** On the box with the button: what it is for, and what it does. */
  box: { title: string; text: string };
  title: (name: string) => string;
  message: string;
}

const DEACTIVATE: Ask = {
  kind: 'deactivate',
  button: 'Deactivate',
  box: {
    title: 'Turn off this account',
    text: 'They can no longer sign in. Their progress is kept.',
  },
  title: (name) => `Deactivate ${name}?`,
  message:
    'They will not be able to sign in. Their roles, progress and history are kept, and you can reactivate them at any time.',
};
const REACTIVATE: Ask = {
  kind: 'reactivate',
  button: 'Reactivate',
  box: {
    title: 'Turn this account on again',
    text: 'They can sign in again, with the roles they had.',
  },
  title: (name) => `Reactivate ${name}?`,
  message: 'They will be able to sign in again, with the roles they had.',
};

export interface AccountCardProps {
  person: Person;
  abilities: Pick<Abilities, 'canSetStatus' | 'deactivateBlocked'>;
  changes: PersonChanges;
}

interface StatusButtonProps {
  ask: Ask;
  blocked: boolean;
  busy: boolean;
  onAsk: () => void;
}

function StatusButton({ ask, blocked, busy, onAsk }: StatusButtonProps): JSX.Element {
  const reason = useId();
  return (
    <>
      <S.AccountButton
        variant="secondary"
        data-danger={ask.kind === 'deactivate' || undefined}
        disabled={blocked}
        aria-disabled={busy || undefined}
        aria-describedby={blocked ? reason : undefined}
        onClick={onAsk}
      >
        {ask.button}
      </S.AccountButton>
      {blocked ? <S.Small id={reason}>{REASON_COPY.yourself}</S.Small> : null}
    </>
  );
}

/** The question before an account is turned off or on, and what a yes to it does. */
function useAsk({ person, abilities, changes }: AccountCardProps) {
  const ask = person.status === 'deactivated' ? REACTIVATE : DEACTIVATE;
  // What the open dialog asks; kept while it closes so its words do not flip.
  const [asked, setAsked] = useState({ ask, open: false });
  const busy = changes.pending !== null;
  const blocked = ask.kind === 'deactivate' && abilities.deactivateBlocked !== null;
  const start = (): void => setAsked({ ask, open: !busy });
  const close = (): void => setAsked((current) => ({ ...current, open: false }));
  const confirm = async (): Promise<void> => {
    await changes.run({ kind: asked.ask.kind });
    close();
  };
  return { ask, asked, busy, blocked, start, close, confirm };
}

/** Whether the person can sign in, and a file of what is kept about them. */
export function StatusSection({
  person,
  canDownload,
}: {
  person: Person;
  canDownload: boolean;
}): JSX.Element {
  const title = useId();
  const { label, meaning } = STATUS_COPY[person.status];
  return (
    <L.SideBlock aria-labelledby={title}>
      <L.SideTitle id={title}>{STATUS}</L.SideTitle>
      <S.Small>
        {label}. {meaning}
      </S.Small>
      {canDownload ? <DownloadData personId={person.id} /> : null}
    </L.SideBlock>
  );
}

type Asking = ReturnType<typeof useAsk>;

/**
 * Turning the account off or on, apart from what is done every day. One button does both ways, so
 * focus stays on it when "Deactivate" turns into "Reactivate".
 */
function AccountBox({
  changes,
  asking,
}: Pick<AccountCardProps, 'changes'> & { asking: Asking }): JSX.Element {
  const { ask, busy, blocked, start } = asking;
  const title = useId();
  return (
    <L.PlainSide>
      <L.SideBlock aria-labelledby={title}>
        <L.SideTitle id={title}>{ask.box.title}</L.SideTitle>
        <S.Small>{ask.box.text}</S.Small>
        <L.SideButtons>
          <StatusButton ask={ask} blocked={blocked} busy={busy} onAsk={start} />
          <ActionMessage changes={changes} place="account" />
        </L.SideButtons>
      </L.SideBlock>
    </L.PlainSide>
  );
}

/** The box with the button, for a viewer who may use it, and the question it asks first. */
export function AccountCard(props: AccountCardProps): JSX.Element {
  const { person, abilities, changes } = props;
  const asking = useAsk(props);
  const { asked, busy, close, confirm } = asking;
  return (
    <>
      {abilities.canSetStatus ? (
        <AccountBox changes={changes} asking={asking} />
      ) : (
        <ActionMessage changes={changes} place="account" />
      )}
      <ConfirmDialog
        open={asked.open}
        tone={asked.ask.kind === 'deactivate' ? 'danger' : 'default'}
        title={asked.ask.title(nameOf({ name: person.displayName, email: person.email }))}
        message={asked.ask.message}
        confirmLabel={asked.ask.button}
        loading={busy}
        onClose={close}
        onConfirm={() => void confirm()}
      />
    </>
  );
}
