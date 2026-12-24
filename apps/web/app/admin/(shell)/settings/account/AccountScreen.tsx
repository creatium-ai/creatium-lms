'use client';

import type { MySignIn } from '@open-lms/contracts';
import { PageHeader } from '@open-lms/maker-ui';
import { useState, type JSX, type ReactNode } from 'react';
import type { ListProblem } from '../../../_list/problem';
import { ProblemCard } from '../../../_list/ProblemCard';
import { PageStack } from '../../../_ui/parts';
import { SettingsTabs } from '../../../_ui/settings';
import type { ShellEntry } from '../../../_ui/shell-model';
import { TouchButton } from '../../../_ui/TouchButton';
import { Outcome } from '../../brand/_screen/Outcome';
import type { AccountAddresses } from './addresses';
import { COPY as C } from './copy';
import { PasswordDialog } from './PasswordDialog';
import * as S from './styles';
import { TurnOffDialog } from './TurnOffDialog';

const Header = ({ entry }: { entry: ShellEntry }): JSX.Element => (
  <PageHeader
    title={entry.label}
    description={entry.summary}
    tabs={<SettingsTabs current={entry.key} />}
  />
);

/** How the person signs in could not be read, so there is nothing to show or change. */
export function AccountProblem(props: { entry: ShellEntry; problem: ListProblem }): JSX.Element {
  const { entry, problem } = props;
  return (
    <PageStack>
      <Header entry={entry} />
      <ProblemCard rows="account" clearHref={entry.path} problem={problem} />
    </PageStack>
  );
}

function Setting(props: { name: string; state: string; children: ReactNode }): JSX.Element {
  return (
    <S.Setting>
      <div>
        <S.Name>{props.name}</S.Name>
        <S.State>{props.state}</S.State>
      </div>
      {props.children}
    </S.Setting>
  );
}

const stateOf = (has: boolean | null, yes: string, no: string): string =>
  ({ true: yes, false: no, null: C.elsewhere })[`${has}`];

type Opened = 'password' | 'off' | null;

/** The two cards. Only what this person may change has a button. */
function Settings(props: SettingsProps): JSX.Element {
  const { signIn, turnOnHref, onAsk } = props;
  const { password, twoStep } = signIn;
  return (
    <>
      <Setting name={C.password} state={stateOf(password.set, C.set, C.notSet)}>
        {password.canChange ? (
          <TouchButton variant="secondary" onClick={() => onAsk('password')}>
            {password.set ? C.change : C.create}
          </TouchButton>
        ) : null}
      </Setting>
      <Setting name={C.twoStep} state={stateOf(twoStep.on, C.on, C.off)}>
        {twoStep.on && twoStep.canTurnOff ? (
          <TouchButton variant="secondary" onClick={() => onAsk('off')}>
            {C.turnOff}
          </TouchButton>
        ) : null}
        {!twoStep.on && twoStep.canTurnOn ? (
          <TouchButton variant="secondary" onClick={() => window.location.assign(turnOnHref)}>
            {C.turnOn}
          </TouchButton>
        ) : null}
      </Setting>
    </>
  );
}

interface SettingsProps {
  signIn: MySignIn;
  turnOnHref: string;
  onAsk: (what: Opened) => void;
}

function useAccount(initial: MySignIn, openPassword: boolean) {
  const [signIn, setSignIn] = useState(initial);
  const [open, setOpen] = useState<Opened>(openPassword ? 'password' : null);
  const [said, setSaid] = useState<string | null>(null);
  return {
    signIn,
    open,
    said,
    close: () => setOpen(null),
    ask: (what: Opened) => {
      setSaid(null);
      setOpen(what);
    },
    saved: (words: string) => (next: MySignIn) => {
      setSignIn(next);
      setSaid(words);
      setOpen(null);
    },
  };
}

export interface AccountScreenProps {
  entry: ShellEntry;
  initial: MySignIn;
  addresses: AccountAddresses;
  /** The person asked for the form before they had to sign in again. */
  openPassword: boolean;
  /** What stands below the cards. */
  children?: ReactNode;
}

/** Two cards: the password, and the second step. */
export function AccountScreen(props: AccountScreenProps): JSX.Element {
  const { entry, initial, addresses, openPassword } = props;
  const { signIn, open, said, close, ask, saved } = useAccount(initial, openPassword);
  const { password, fresh } = signIn;
  const dialog = { fresh, onClose: close };
  return (
    <PageStack>
      <Header entry={entry} />
      <S.Cards>
        <Outcome message={said === null ? null : { tone: 'done', text: said }} />
        <Settings signIn={signIn} turnOnHref={addresses.turnOn} onAsk={ask} />
      </S.Cards>
      {props.children}
      {open === 'password' ? (
        <PasswordDialog
          {...dialog}
          title={password.set ? C.change : C.create}
          againHref={addresses.passwordAgain}
          onSaved={saved(C.saved)}
        />
      ) : null}
      {open === 'off' ? (
        <TurnOffDialog {...dialog} againHref={addresses.again} onSaved={saved(C.isOff)} />
      ) : null}
    </PageStack>
  );
}
