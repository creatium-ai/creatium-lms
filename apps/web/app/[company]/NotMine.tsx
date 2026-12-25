'use client';

import type { JSX } from 'react';
import { ActionLink } from '../admin/_ui/parts';
import { StateActionButton } from '../admin/_ui/StateActions';
import {
  StateActions,
  StateBody,
  StateMain,
  StateRoot,
  StateTitle,
} from '../admin/_ui/StateCard.styles';

const COPY = {
  title: (company: string) => `Your account does not open ${company}`,
  body: 'Go to your own LMS, or sign out and use another account.',
  home: 'Go to my LMS',
} as const;

export interface NotMineProps {
  company: string;
  home: string;
  signOutPath: string;
}

/** Said at the address itself, so nobody lands in their own LMS and wonders why. */
export function NotMine({ company, home, signOutPath }: NotMineProps): JSX.Element {
  return (
    <StateMain>
      <StateRoot>
        <StateTitle>{COPY.title(company)}</StateTitle>
        <StateBody>{COPY.body}</StateBody>
        <StateActions>
          <ActionLink href={home}>{COPY.home}</ActionLink>
          <StateActionButton action="sign_out" signInPath={null} signOutPath={signOutPath} />
        </StateActions>
      </StateRoot>
    </StateMain>
  );
}
