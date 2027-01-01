'use client';

import { styled } from '@mui/material/styles';
import { Button, Notice } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type JSX, type RefObject } from 'react';
import { StateActionButton } from '../admin/_ui/StateActions';
import { StateActions, StateRoot, StateTitle } from '../admin/_ui/StateCard.styles';
import { requestStateFocus, takeStateFocus } from '../admin/_ui/state-focus';
import { acceptPolicyAction } from './accept-action';
import { GATE, leftText } from './copy';
import type { OpenPolicy } from './open-policy';
import { PolicyContent } from './PolicyContent';

const Sheet = styled(StateRoot)(({ theme }) => ({
  maxWidth: 720,
  justifyItems: 'stretch',
  textAlign: 'start',
  gap: theme.maker.space.md,
}));

const Title = styled(StateTitle)({ '&:focus': { outline: 'none' } });

const Name = styled('h2')(({ theme }) => ({
  ...theme.typography.cardTitle,
  margin: 0,
  color: theme.maker.text.primary,
  overflowWrap: 'anywhere',
}));

const Left = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  margin: 0,
  color: theme.maker.text.secondary,
}));

const Steps = styled(StateActions)({ justifyContent: 'flex-start' });

/** The heading takes the focus when this replaces a page that had it, and for each next policy. */
function useHeadingFocus(shown: string): RefObject<HTMLHeadingElement | null> {
  const heading = useRef<HTMLHeadingElement>(null);
  const last = useRef(shown);
  useEffect(() => {
    if (takeStateFocus() || last.current !== shown) {
      heading.current?.focus();
      window.scrollTo?.({ top: 0 });
    }
    last.current = shown;
  }, [shown]);
  return heading;
}

function useAccept({ id, version }: OpenPolicy) {
  const router = useRouter();
  const [sending, setSending] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [said, setSaid] = useState<string | null>(null);
  const accept = async (): Promise<void> => {
    setSending(true);
    setSaid(null);
    // The call never came back, or the page is older than the server's code.
    const answer = await acceptPolicyAction(id, version).catch(() => 'failed' as const);
    setSending(false);
    if (answer === 'failed') {
      setSaid(GATE.failed);
      return;
    }
    setSaid(answer === 'changed' ? GATE.changed : null);
    // The same address again: the next policy, or the page the person wanted.
    startRefresh(() => router.refresh());
  };
  return { busy: sending || refreshing, said, accept: () => void accept() };
}

export interface AcceptPolicyProps {
  policy: OpenPolicy;
  signOutPath: string | null;
  /** Found by a page while an older frame is on screen: the whole frame is asked for again. */
  stale?: boolean;
}

/** One policy at a time, with nothing else to do but read it, accept it or sign out. */
export function AcceptPolicy({ policy, signOutPath, stale }: AcceptPolicyProps): JSX.Element {
  const router = useRouter();
  const heading = useHeadingFocus(`${policy.id} ${policy.version}`);
  const { busy, said, accept } = useAccept(policy);
  useEffect(() => {
    if (stale) {
      requestStateFocus();
      router.refresh();
    }
  }, [router, stale]);
  return (
    <Sheet>
      <Title ref={heading} tabIndex={-1}>
        {GATE.title}
      </Title>
      <Name>{policy.title}</Name>
      {/* A new one for each policy: a box that was ticked belongs to the policy it was in. */}
      <PolicyContent key={`${policy.id} ${policy.version}`} content={policy.content} />
      {said ? (
        <Notice tone="warning" role="alert">
          {said}
        </Notice>
      ) : null}
      <Steps>
        <Button loading={busy} busyLabel={GATE.accepting} onClick={accept}>
          {GATE.accept}
        </Button>
        {signOutPath === null ? null : (
          <StateActionButton action="sign_out" signInPath={null} signOutPath={signOutPath} />
        )}
      </Steps>
      {policy.left > 1 ? <Left>{leftText(policy.left)}</Left> : null}
    </Sheet>
  );
}
