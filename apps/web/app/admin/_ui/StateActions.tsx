'use client';

import { styled } from '@mui/material/styles';
import { ArrowRightIcon, Button, RefreshIcon, SrOnly, type ButtonProps } from '@open-lms/maker-ui';
import { usePathname, useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent, type JSX } from 'react';
import { LEARNER_HOME } from '../../(learner)/_ui/routes';
import { useTexts } from '../../_language/LanguageProvider';
import { ActionLink } from './parts';
import type { StateAction } from './state-copy';
import { MESSAGE_WORDS } from './words';

export interface AuthPaths {
  /** Where sign-in lives; null draws no sign-in button. */
  signInPath: string | null;
  /** A page supplied by the server, when it already knows which query to keep. */
  signInReturnTo?: string;
  /** Where sign-out lives; null draws no sign-out button. */
  signOutPath: string | null;
}

const RetryStatus = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
  // Keep other actions beside the button and put the outcome on its own line.
  flexBasis: '100%',
  order: 1,
  '&[data-visible="false"]': { position: 'absolute' },
}));

interface RetryButtonProps {
  onRetry?: () => void;
  statusAlign?: 'start' | 'center';
}

export function RetryButton({ onRetry, statusAlign = 'center' }: RetryButtonProps): JSX.Element {
  const C = useTexts(MESSAGE_WORDS);
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [tried, setTried] = useState(false);
  const failed = tried && !pending;
  const retry = (): void => {
    setTried(true);
    startTransition(() => (onRetry ? onRetry() : router.refresh()));
  };
  return (
    <>
      <Button loading={pending} startIcon={<RefreshIcon />} onClick={retry}>
        {C.tryAgain}
      </Button>
      <RetryStatus role="status" data-visible={failed} sx={{ textAlign: statusAlign }}>
        {pending ? <SrOnly>{C.checking}</SrOnly> : null}
        {failed ? C.stillFails : null}
      </RetryStatus>
    </>
  );
}

/** Adds the filters in the address, which only the browser knows, to the page to come back to. */
export function keepQuery(event: FormEvent<HTMLFormElement>): void {
  const field = event.currentTarget.elements.namedItem('returnTo');
  if (field instanceof HTMLInputElement) {
    field.value = window.location.pathname + window.location.search;
  }
}

interface SignInFormProps {
  path: string;
  returnTo?: string;
  /** Sets up a one-time code on the way. */
  setUp?: boolean;
  label?: string;
  button?: Pick<ButtonProps, 'size' | 'variant'>;
}

/** Goes through sign-in and comes back to the page the person is on. */
export function SignInForm({ path, returnTo, setUp, label, button }: SignInFormProps): JSX.Element {
  const { signIn } = useTexts(MESSAGE_WORDS);
  const pathname = usePathname();
  return (
    <form action={path} method="get" onSubmit={returnTo === undefined ? keepQuery : undefined}>
      <input type="hidden" name="returnTo" value={returnTo ?? pathname} />
      {setUp ? <input type="hidden" name="setup" value="two-step" /> : null}
      <Button type="submit" {...button}>
        {label ?? signIn}
      </Button>
    </form>
  );
}

/** Comes back to this page: an admin with a new one-time code signs in again right away. */
function SignOutForm({ path }: { path: string }): JSX.Element {
  const { signOut } = useTexts(MESSAGE_WORDS);
  const returnTo = usePathname();
  return (
    <form action={path} method="post" onSubmit={keepQuery}>
      <input type="hidden" name="returnTo" value={returnTo} />
      <Button type="submit" variant="secondary">
        {signOut}
      </Button>
    </form>
  );
}

interface ActionProps extends AuthPaths {
  action: StateAction;
}

/** The steps that can really be taken: sign-in and sign-out only once their routes exist. */
export function availableActions(
  actions: readonly StateAction[],
  { signInPath, signOutPath }: AuthPaths,
): StateAction[] {
  const missing: StateAction[] = [];
  if (signInPath === null) {
    missing.push('sign_in');
  }
  if (signOutPath === null) {
    missing.push('sign_out');
  }
  return actions.filter((action) => !missing.includes(action));
}

/** One next step, as a button or a link. */
export function StateActionButton({
  action,
  signInPath,
  signInReturnTo,
  signOutPath,
}: ActionProps): JSX.Element | null {
  const C = useTexts(MESSAGE_WORDS);
  if (action === 'retry') {
    return <RetryButton />;
  }
  if (action === 'reload') {
    // The whole document: what this tab holds is about the other LMS.
    return (
      <Button startIcon={<RefreshIcon />} onClick={() => window.location.reload()}>
        {C.reload}
      </Button>
    );
  }
  if (action === 'learning') {
    return (
      <ActionLink href={LEARNER_HOME}>
        {C.toMyLearning}
        <ArrowRightIcon />
      </ActionLink>
    );
  }
  if (action === 'sign_in') {
    return signInPath === null ? null : <SignInForm path={signInPath} returnTo={signInReturnTo} />;
  }
  return signOutPath === null ? null : <SignOutForm path={signOutPath} />;
}
