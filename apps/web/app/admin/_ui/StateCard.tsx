'use client';

import { CopyButton, InlineCode } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX, type ReactNode } from 'react';
import { BookMark } from '../../_brand/BookMark';
import { useTexts } from '../../_language/LanguageProvider';
import type { AdminState } from '../_guard/decide';
import type { AdminIconName } from '../_menu/menu';
import { AdminIcon } from './AdminIcon';
import { PRODUCT_NAME } from './brand';
import { availableActions, StateActionButton, type AuthPaths } from './StateActions';
import {
  Reference,
  ReferenceLabel,
  StateActions,
  StateBody,
  StateMain,
  StateProduct,
  StateRoot,
  StateTile,
  StateTitle,
} from './StateCard.styles';
import { STATE_COPY } from './state-copy';
import { takeStateFocus } from './state-focus';
import { MESSAGE_WORDS, STATE_WORDS } from './words';

export interface MessageCardProps {
  icon: AdminIconName;
  title: string;
  body: string;
  /** A reference support can look up, shown with a copy button. */
  reference?: string | null;
  actions?: ReactNode;
}

/** What support needs to find a failure, with a button to copy it. */
export function ReferenceRow({ value }: { value: string }): JSX.Element {
  const C = useTexts(MESSAGE_WORDS);
  return (
    <Reference>
      <span>
        <ReferenceLabel>{C.reference} </ReferenceLabel>
        <InlineCode size="md">{value}</InlineCode>
      </span>
      <CopyButton size="sm" text={value} label={C.copyReference} />
    </Reference>
  );
}

/** The card every admin state is drawn in: tile, product name, the one heading, a line, next steps. */
export function MessageCard(props: MessageCardProps): JSX.Element {
  const { icon, title, body, reference, actions } = props;
  const { adminOf } = useTexts(MESSAGE_WORDS);
  return (
    <StateRoot>
      <StateTile aria-hidden="true">
        <AdminIcon name={icon} size={24} />
      </StateTile>
      <StateProduct>
        <BookMark size={18} />
        {adminOf(PRODUCT_NAME)}
      </StateProduct>
      <StateTitle>{title}</StateTitle>
      <StateBody>{body}</StateBody>
      {reference ? <ReferenceRow value={reference} /> : null}
      {actions ? <StateActions>{actions}</StateActions> : null}
    </StateRoot>
  );
}

export interface StateCardProps extends AuthPaths {
  state: AdminState;
}

/** Why the admin area cannot be shown, in plain words, with what to do next. */
export function StateCard({ state, signInPath, signOutPath }: StateCardProps): JSX.Element {
  const C = useTexts(MESSAGE_WORDS);
  const { icon, actions: steps } = STATE_COPY[state.kind];
  const copy = useTexts(STATE_WORDS)[state.kind];
  const body = state.limit ? C.peopleLimit(state.limit) : copy.body;
  if (state.kind === 'company_closed') {
    return (
      <StateRoot>
        <StateTitle>{copy.title}</StateTitle>
        <StateBody>{body}</StateBody>
      </StateRoot>
    );
  }
  const paths = { signInPath, signOutPath };
  const actions = availableActions(steps, paths);
  const buttons = actions.map((action) => (
    <StateActionButton key={action} action={action} {...paths} />
  ));
  return (
    <MessageCard
      icon={icon}
      title={copy.title}
      body={state.kind === 'error' && state.requestId ? C.withReference : body}
      reference={state.requestId}
      actions={buttons.length > 0 ? buttons : null}
    />
  );
}

/** A state as a whole page, for when there is no shell to draw it in. */
export function StateScreen(props: StateCardProps): JSX.Element {
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    if (takeStateFocus()) {
      main.current?.focus();
    }
  }, []);
  return (
    <StateMain ref={main} tabIndex={-1}>
      <StateCard {...props} />
    </StateMain>
  );
}
