'use client';

import type { MySignIn } from '@open-lms/contracts';
import { useState, type JSX, type ReactNode } from 'react';
import type { ListProblem } from '../../../_list/problem';
import { ProblemCard } from '../../../_list/ProblemCard';
import { AdminIcon } from '../../../_ui/AdminIcon';
import { SettingsPageTop, SettingsStack } from '../../../_ui/settings';
import { Rows, RowTile } from '../../../_ui/settings-styles';
import type { ShellEntry } from '../../../_ui/shell-model';
import { TouchButton } from '../../../_ui/TouchButton';
import { Outcome, type Message } from '../../brand/_screen/Outcome';
import type { AccountAddresses } from './addresses';
import { COPY as C } from './copy';
import { PasswordDialog } from './PasswordDialog';
import * as S from './styles';
import { TurnOffDialog } from './TurnOffDialog';

/** How the person signs in could not be read, so there is nothing to show or change. */
export function AccountProblem(props: { entry: ShellEntry; problem: ListProblem }): JSX.Element {
  const { entry, problem } = props;
  return (
    <SettingsStack>
      <SettingsPageTop entry={entry} />
      <ProblemCard rows="account" clearHref={entry.path} problem={problem} />
    </SettingsStack>
  );
}

function Setting(props: {
  icon: 'key' | 'lock';
  name: string;
  state: string;
  children: ReactNode;
}): JSX.Element {
  return (
    <S.Setting>
      <RowTile>
        <AdminIcon name={props.icon} size={22} />
      </RowTile>
      <S.Words>
        <S.Name>{props.name}</S.Name>
        <S.State>{props.state}</S.State>
      </S.Words>
      {props.children}
    </S.Setting>
  );
}

const stateOf = (has: boolean | null, yes: string, no: string): string =>
  ({ true: yes, false: no, null: C.elsewhere })[`${has}`];

type Opened = 'password' | 'off' | null;

function TwoStep(
  props: Omit<SettingsProps, 'signIn'> & { twoStep: NonNullable<MySignIn['twoStep']> },
): JSX.Element {
  const { twoStep, turnOnHref, onAsk } = props;
  const state = twoStep.asked === false ? C.notAsked : stateOf(twoStep.on, C.on, C.off);
  return (
    <Setting icon="lock" name={C.twoStep} state={state}>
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
  );
}

/** One row for each way. Only what this person may change has a button. */
function Settings(props: SettingsProps): JSX.Element {
  const { signIn, turnOnHref, onAsk } = props;
  const { password, twoStep } = signIn;
  return (
    <Rows component="ul">
      <Setting icon="key" name={C.password} state={stateOf(password.set, C.set, C.notSet)}>
        {password.canChange ? (
          <TouchButton
            variant="secondary"
            aria-label={password.set ? C.change : C.create}
            onClick={() => onAsk('password')}
          >
            {password.set ? C.changeShort : C.createShort}
          </TouchButton>
        ) : null}
      </Setting>
      {twoStep ? <TwoStep twoStep={twoStep} turnOnHref={turnOnHref} onAsk={onAsk} /> : null}
    </Rows>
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
  const [said, setSaid] = useState<Message>(null);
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
      setSaid({ tone: 'done', text: words });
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

/** One card: the password, and the second step where the install has one. */
export function AccountScreen(props: AccountScreenProps): JSX.Element {
  const { entry, initial, addresses, openPassword } = props;
  const { signIn, open, said, close, ask, saved } = useAccount(initial, openPassword);
  const { password, fresh } = signIn;
  const dialog = { fresh, onClose: close };
  return (
    <SettingsStack>
      <SettingsPageTop entry={entry} />
      <S.Cards>
        <Outcome message={said} />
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
    </SettingsStack>
  );
}
