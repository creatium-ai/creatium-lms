'use client';

import { ArrowRightIcon, Lozenge } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { LmsLogo } from './LmsLogo';
import * as S from './list-styles';
import { MY_LMS_TITLE, OPEN_NOW, openLmsPath } from './paths';
import { addressIfNeeded, runsText, sharesName, type LmsRow } from './row';

interface LmsProps {
  lms: LmsRow;
  to?: string;
  /** Another one has the same name, so the address stays also on a phone. */
  twin: boolean;
}

function Lms({ lms, to, twin }: LmsProps): JSX.Element {
  const { id, name, address, logo, role, open } = lms;
  return (
    // Not a Next.js link: it is never read ahead, and the whole page is left behind.
    <S.Row href={openLmsPath({ id, ...(to ? { to } : {}) })} aria-current={open || undefined}>
      <S.Tile aria-hidden="true">
        <LmsLogo name={name} logo={logo} />
      </S.Tile>
      <S.Words>
        <strong>{name}</strong>
        {address === null ? null : <span data-address={twin ? 'always' : 'wide'}>{address}</span>}
        <span>{role}</span>
      </S.Words>
      {open ? <Lozenge>{OPEN_NOW}</Lozenge> : <ArrowRightIcon size={20} />}
    </S.Row>
  );
}

export interface LmsListProps {
  items: readonly LmsRow[];
  /** The home to open there, when the person signed in at one. */
  to?: string;
}

/** A press opens the LMS. Roles are only shown: they are given by the admins of each LMS. */
export function LmsList({ items, to }: LmsListProps): JSX.Element {
  return (
    <S.List>
      {items.map((lms) => (
        <li key={lms.id}>
          <Lms lms={lms} to={to} twin={sharesName(lms, items)} />
        </li>
      ))}
    </S.List>
  );
}

/** For Settings > Your account. The address is left out where the name says enough. */
export function AccountLms({ items }: { items: readonly LmsRow[] }): JSX.Element {
  const runs = runsText(items);
  return (
    <section aria-label={MY_LMS_TITLE}>
      <S.Head>
        <h2>{MY_LMS_TITLE}</h2>
        {runs === null ? null : <span>{runs}</span>}
      </S.Head>
      <LmsList items={items.map((lms) => ({ ...lms, address: addressIfNeeded(lms, items) }))} />
    </section>
  );
}
