'use client';

import type { OrgUnit, UnitRoleHolder, UnitRoleHolderList } from '@open-lms/contracts';
import { useRef, type JSX } from 'react';
import { ActionLink, VisuallyHidden } from '../../../_ui/parts';
import { unitManagersHref } from '../../roles/_state/address';
import { givenBy, holderRoles, MANAGERS_COPY, managersLine, personName } from '../_copy/people';
import type { Answer } from '../_data/answer';
import { usePages } from '../_data/usePages';
import { Fold } from '../_parts/Fold';
import { ListEnd } from '../_parts/ListEnd';
import { Quiet } from '../_tree/styles';
import { PersonRow } from './PersonRow';
import { ManagersCard, People } from './styles';

interface ManagersSectionProps {
  unit: OrgUnit;
  first: Answer<UnitRoleHolderList>;
  linked: boolean;
}

/**
 * Who manages the team, as one line. Its arrow opens each of them, and the way to where that is
 * changed.
 */
export function ManagersSection({ unit, first, linked }: ManagersSectionProps): JSX.Element {
  const holders = usePages<UnitRoleHolder>({ view: 'managers', id: unit.id }, first);
  const { items, hasMore, problem } = holders;
  const list = useRef<HTMLUListElement>(null);
  return (
    <ManagersCard aria-label={MANAGERS_COPY.title}>
      <Fold
        title={MANAGERS_COPY.title}
        line={problem ? undefined : managersLine(items.map(personName), hasMore)}
      >
        <People ref={list} aria-label={MANAGERS_COPY.list}>
          {items.map((holder) => (
            <PersonRow
              key={holder.id}
              person={holder}
              linked={linked}
              notes={[holderRoles(holder), givenBy(holder.roles.map((role) => role.source))]}
            />
          ))}
        </People>
        {holders.status === 'loaded' && items.length === 0 ? (
          <Quiet>{MANAGERS_COPY.empty}</Quiet>
        ) : null}
        <ListEnd pages={holders} moreLabel={MANAGERS_COPY.more} list={list} />
        <ActionLink href={unitManagersHref(unit.id)}>
          {MANAGERS_COPY.change}
          <VisuallyHidden>{MANAGERS_COPY.changeWhat}</VisuallyHidden>
        </ActionLink>
      </Fold>
    </ManagersCard>
  );
}
