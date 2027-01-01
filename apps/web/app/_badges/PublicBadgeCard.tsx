'use client';

import { styled } from '@mui/material/styles';
import type { PublicBadge } from '@open-lms/contracts';
import type { JSX } from 'react';
import { StateBody, StateMain, StateRoot, StateTitle } from '../admin/_ui/StateCard.styles';
import { BadgePicture } from './BadgePicture';
import { badgeColors } from './colors';
import { givenBy } from './public-page';

const ANYWHERE = 'anywhere';

const Logo = styled('img')({
  display: 'block',
  maxWidth: 'min(200px, 100%)',
  maxHeight: 48,
  objectFit: 'contain',
});

const About = styled(StateBody)({ overflowWrap: ANYWHERE });

/** Who has it stands apart from what it is, and is as easy to read. */
const Person = styled('p')(({ theme }) => ({
  ...theme.typography.cardTitle,
  maxWidth: '100%',
  margin: `${theme.maker.space.md}px 0 0`,
  color: theme.maker.text.primary,
  overflowWrap: ANYWHERE,
}));

const Given = styled('p')(({ theme }) => ({
  ...theme.typography.bodySm,
  maxWidth: '100%',
  margin: 0,
  color: theme.maker.text.secondary,
  overflowWrap: ANYWHERE,
}));

interface PublicBadgeCardProps {
  badge: PublicBadge;
  /** Null: the company has none, and its name is enough. */
  logo: string | null;
  /** The address of the badge's own picture. Null: its shape is drawn. */
  picture: string | null;
}

/** A badge as anyone sees it who has the address. The name of the company is always written out. */
export function PublicBadgeCard({ badge, logo, picture }: PublicBadgeCardProps): JSX.Element {
  const { name, about, shape, person, company, look, givenOn } = badge;
  return (
    <StateMain>
      <StateRoot>
        {logo === null ? null : <Logo src={logo} alt="" />}
        <BadgePicture {...{ shape, picture }} colors={badgeColors(look)} size={96} />
        <StateTitle>{name}</StateTitle>
        <About>{about}</About>
        <Person>{person}</Person>
        <Given>{givenBy(company, givenOn)}</Given>
      </StateRoot>
    </StateMain>
  );
}

/** The same page without a badge on it. */
export const WordsCard = ({ title, body }: { title: string; body?: string }): JSX.Element => (
  <StateMain>
    <StateRoot>
      <StateTitle>{title}</StateTitle>
      {body === undefined ? null : <StateBody>{body}</StateBody>}
    </StateRoot>
  </StateMain>
);
