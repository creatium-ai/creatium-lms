'use client';

import { ArrowRightIcon, MakerIcon } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX, type ReactNode } from 'react';
import { useTexts } from '../../_language/LanguageProvider';
import { ActionLink } from '../../admin/_ui/parts';
import { RetryButton, StateActionButton, type AuthPaths } from '../../admin/_ui/StateActions';
import { ReferenceRow } from '../../admin/_ui/StateCard';
import {
  StateActions,
  StateBody,
  StateRoot,
  StateTile,
  StateTitle,
} from '../../admin/_ui/StateCard.styles';
import { takeStateFocus } from '../../admin/_ui/state-focus';
import { MESSAGE_WORDS } from '../../admin/_ui/words';
import { AnyLength, MidwayRoot } from '../_course/CourseView.styles';
import { LEARNER_HOME, MY_COURSES_PATH } from './routes';
import { LEARNER_COPY, type LearnerAction, type LearnerCopy, type MessageKind } from './state-copy';
import { LEARNER_WORDS } from './words';

export interface LearnerMessageProps extends AuthPaths {
  kind: MessageKind;
  /** A reference support can look up, shown with a copy button. */
  requestId?: string | null;
  limit?: number;
  /** In place of the usual words, where they can say a day. */
  body?: string;
  /** What to do first, before the usual steps. */
  first?: ReactNode;
  /** What "Try again" does. Left out, it asks the server for the page again. */
  onRetry?: () => void;
  /** The course to go back to, when it can still be opened. */
  course?: { title: string; href: string };
}

function ActionButton(props: { action: LearnerAction } & Omit<LearnerMessageProps, 'kind'>) {
  const { action, onRetry, course, ...paths } = props;
  const C = useTexts(MESSAGE_WORDS);
  if (action === 'my_courses') {
    return (
      <ActionLink href={course?.href ?? MY_COURSES_PATH}>
        <AnyLength>{C.backTo(course?.title ?? C.myCourses)}</AnyLength>
        <ArrowRightIcon />
      </ActionLink>
    );
  }
  // A link and not the sign-in button, which would come back to this same address.
  if (action === 'home') {
    return (
      <ActionLink href={LEARNER_HOME}>
        {C.toSignIn}
        <ArrowRightIcon />
      </ActionLink>
    );
  }
  if (action === 'retry') {
    return <RetryButton onRetry={onRetry} />;
  }
  return <StateActionButton action={action} {...paths} />;
}

/** The steps that can really be taken: sign-in and sign-out only once their routes exist. */
export function learnerActions(copy: LearnerCopy, paths: AuthPaths): LearnerAction[] {
  return copy.actions.filter(
    (action) =>
      !(action === 'sign_in' && paths.signInPath === null) &&
      !(action === 'sign_out' && paths.signOutPath === null),
  );
}

interface ActionsProps {
  first: ReactNode;
  children: ReactNode[];
}

function Actions({ first, children }: ActionsProps): JSX.Element | null {
  return first || children.length > 0 ? (
    <StateActions data-steps>
      {first}
      {children}
    </StateActions>
  ) : null;
}

/** Why something in the learner area cannot be shown, in plain words, with what to do next. */
export function LearnerMessage(props: LearnerMessageProps): JSX.Element {
  const { kind, requestId, limit, body: words, first, ...rest } = props;
  const C = useTexts(MESSAGE_WORDS);
  const copy = LEARNER_COPY[kind];
  const text = useTexts(LEARNER_WORDS)[kind];
  // This one's own words already say who to give the reference to.
  const detail = limit ? C.peopleLimit(limit) : (words ?? text.body);
  const body = requestId && kind !== 'not_configured' ? C.withReference : detail;
  return (
    <StateRoot data-message>
      <StateTile aria-hidden="true">
        <MakerIcon name={copy.icon} size={24} />
      </StateTile>
      <StateTitle>{text.title}</StateTitle>
      <StateBody>{body}</StateBody>
      {requestId ? <ReferenceRow value={requestId} /> : null}
      <Actions first={first}>
        {learnerActions(copy, rest).map((action) => (
          <ActionButton key={action} action={action} {...rest} />
        ))}
      </Actions>
    </StateRoot>
  );
}

/** A state in place of every page. It takes focus when it replaces a page that had it. */
export function LearnerStateScreen(props: LearnerMessageProps): JSX.Element {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (takeStateFocus()) {
      root.current?.focus();
    }
  }, []);
  return (
    <MidwayRoot ref={root} tabIndex={-1}>
      <LearnerMessage {...props} />
    </MidwayRoot>
  );
}
