'use client';

import type { Person } from '@open-lms/contracts';
import { ConfirmDialog } from '@open-lms/maker-ui';
import { useId, useState, type JSX, type ReactNode } from 'react';
import { nameOf, STATUS, STATUS_COPY } from '../_copy/people';
import { REASON_COPY } from '../_copy/reasons';
import { ActionMessage } from './ActionMessage';
import * as L from './layout';
import type { Abilities } from './rules';
import * as S from './styles';
import type { PersonChanges } from './usePersonChanges';

interface Ask {
  kind: 'deactivate' | 'reactivate';
  button: string;
  title: (name: string) => string;
  message: string;
}

const DEACTIVATE: Ask = {
  kind: 'deactivate',
  button: 'Deactivate',
  title: (name) => `Deactivate ${name}?`,
  message:
    'They will not be able to sign in. Their roles, progress and history are kept, and you can reactivate them at any time.',
};
const REACTIVATE: Ask = {
  kind: 'reactivate',
  button: 'Reactivate',
  title: (name) => `Reactivate ${name}?`,
  message: 'They will be able to sign in again, with the roles they had.',
};

export interface AccountSectionProps {
  person: Person;
  abilities: Pick<Abilities, 'canSetStatus' | 'deactivateBlocked'>;
  changes: PersonChanges;
  /** Over the button that turns the account off: what else can be changed. */
  children?: ReactNode;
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
      <S.QuietButton
        variant="tertiary"
        disabled={blocked}
        aria-disabled={busy || undefined}
        aria-describedby={blocked ? reason : undefined}
        onClick={onAsk}
      >
        {ask.button}
      </S.QuietButton>
      {blocked ? <S.Small id={reason}>{REASON_COPY.yourself}</S.Small> : null}
    </>
  );
}

/** The question before an account is turned off or on, and what a yes to it does. */
function useAsk({ person, abilities, changes }: AccountSectionProps) {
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

/**
 * Whether the person can sign in. One button does both ways, so focus stays on it when
 * "Deactivate" turns into "Reactivate".
 */
export function AccountSection(props: AccountSectionProps): JSX.Element {
  const { person, abilities, changes, children } = props;
  const title = useId();
  const { label, meaning } = STATUS_COPY[person.status];
  const { ask, asked, busy, blocked, start, close, confirm } = useAsk(props);
  return (
    <L.SideBlock aria-labelledby={title}>
      <L.SideTitle id={title}>{STATUS}</L.SideTitle>
      <S.Small>
        {label}. {meaning}
      </S.Small>
      <L.SideButtons>
        {children}
        {abilities.canSetStatus ? (
          <StatusButton ask={ask} blocked={blocked} busy={busy} onAsk={start} />
        ) : null}
        <ActionMessage changes={changes} place="account" />
      </L.SideButtons>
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
    </L.SideBlock>
  );
}
