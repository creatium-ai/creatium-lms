'use client';

import type { MySignIn } from '@open-lms/contracts';
import { useRef, useState, type JSX, type ReactNode, type RefObject } from 'react';
import { useCleanAddress } from '../../../_list/paging';
import type { ListProblem } from '../../../_list/problem';
import { ProblemCard } from '../../../_list/ProblemCard';
import { AdminIcon } from '../../../_ui/AdminIcon';
import { SettingsPageTop, SettingsStack } from '../../../_ui/settings';
import { Rows } from '../../../_ui/settings-styles';
import type { ShellEntry } from '../../../_ui/shell-model';
import { TouchButton } from '../../../_ui/TouchButton';
import { Outcome, type Message } from '../../brand/_screen/Outcome';
import type { AccountAddresses } from './addresses';
import { COPY as C } from './copy';
import { GoogleSetting } from './GoogleSetting';
import { PasswordDialog } from './PasswordDialog';
import { Setting } from './Setting';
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

const stateOf = (has: boolean | null, yes: string, no: string): string =>
  ({ true: yes, false: no, null: C.elsewhere })[`${has}`];

type Question = 'password' | 'off';
type Opened = Question | null;

/** What has the focus once a question is closed: the button of its row, whatever that says by then. */
type Buttons = Readonly<Record<Question, RefObject<HTMLButtonElement | null>>>;

function TwoStep(
  props: Omit<SettingsProps, 'signIn'> & { twoStep: NonNullable<MySignIn['twoStep']> },
): JSX.Element {
  const { twoStep, turnOnHref, buttons, onAsk } = props;
  const state = twoStep.asked === false ? C.notAsked : stateOf(twoStep.on, C.on, C.off);
  return (
    <Setting icon={<AdminIcon name="lock" size={22} />} name={C.twoStep} state={state}>
      {twoStep.on && twoStep.canTurnOff ? (
        <TouchButton ref={buttons.off} variant="secondary" onClick={() => onAsk('off')}>
          {C.turnOff}
        </TouchButton>
      ) : null}
      {!twoStep.on && twoStep.canTurnOn ? (
        <TouchButton
          ref={buttons.off}
          variant="secondary"
          onClick={() => window.location.assign(turnOnHref)}
        >
          {C.turnOn}
        </TouchButton>
      ) : null}
    </Setting>
  );
}

/** One row for each way. Only what this person may change has a button. */
function Settings(props: SettingsProps): JSX.Element {
  const { signIn, turnOnHref, buttons, onAsk } = props;
  const { password, twoStep } = signIn;
  return (
    <Rows component="ul">
      <Setting
        icon={<AdminIcon name="key" size={22} />}
        name={C.password}
        state={stateOf(password.set, C.set, C.notSet)}
      >
        {password.canChange ? (
          <TouchButton
            ref={buttons.password}
            variant="secondary"
            aria-label={password.set ? C.change : C.create}
            onClick={() => onAsk('password')}
          >
            {password.set ? C.changeShort : C.createShort}
          </TouchButton>
        ) : null}
      </Setting>
      {twoStep ? <TwoStep {...{ twoStep, turnOnHref, buttons, onAsk }} /> : null}
      <GoogleSetting linked={signIn.google !== undefined} />
    </Rows>
  );
}

interface SettingsProps {
  signIn: MySignIn;
  turnOnHref: string;
  buttons: Buttons;
  onAsk: (what: Question) => void;
}

function useAccount(initial: MySignIn, openPassword: boolean) {
  const [signIn, setSignIn] = useState(initial);
  const [read, setRead] = useState(initial);
  // The page was read again, as after a change that got no answer.
  if (read !== initial) {
    setRead(initial);
    setSignIn(initial);
  }
  const [open, setOpen] = useState<Opened>(openPassword ? 'password' : null);
  const [said, setSaid] = useState<Message>(null);
  return {
    signIn,
    open,
    said,
    close: () => setOpen(null),
    ask: (what: Question) => {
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

/** The button of the row, or what was said once the row and its button are gone. */
const orElse = (
  button: RefObject<HTMLElement | null>,
  said: RefObject<HTMLElement | null>,
): RefObject<HTMLElement | null> => ({
  get current() {
    return button.current ?? said.current;
  },
});

/** One card: the password, and the second step where the install has one. */
export function AccountScreen(props: AccountScreenProps): JSX.Element {
  const { entry, initial, addresses, openPassword } = props;
  const { signIn, open, said, close, ask, saved } = useAccount(initial, openPassword);
  // Read once: a reload must not open the form again.
  useCleanAddress(true, entry.path);
  const { password, fresh } = signIn;
  const buttons: Buttons = { password: useRef(null), off: useRef(null) };
  const outcome = useRef<HTMLDivElement>(null);
  const dialog = { fresh, onClose: close };
  return (
    <SettingsStack>
      <SettingsPageTop entry={entry} />
      <S.Cards>
        <Outcome message={said} place={outcome} />
        <Settings signIn={signIn} turnOnHref={addresses.turnOn} buttons={buttons} onAsk={ask} />
      </S.Cards>
      {props.children}
      {open === 'password' ? (
        <PasswordDialog
          {...dialog}
          title={password.set ? C.change : C.create}
          againHref={addresses.passwordAgain}
          returnFocus={buttons.password}
          onSaved={saved(C.saved)}
        />
      ) : null}
      {open === 'off' ? (
        <TurnOffDialog
          {...dialog}
          againHref={addresses.again}
          returnFocus={orElse(buttons.off, outcome)}
          onSaved={saved(C.isOff)}
        />
      ) : null}
    </SettingsStack>
  );
}
