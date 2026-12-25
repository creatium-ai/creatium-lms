'use client';

import type { OrgUnit, OrgUnitList } from '@open-lms/contracts';
import { useRef, type JSX } from 'react';
import { NameLink } from '../../../_list/styles';
import { unitHref } from '../_actions/rules';
import { INSIDE, peopleCount, ROW_COPY, teamsLine, unitCount } from '../_copy/org-tree';
import type { Answer } from '../_data/answer';
import { usePages } from '../_data/usePages';
import { Fold } from '../_parts/Fold';
import { ListEnd } from '../_parts/ListEnd';
import { Quiet } from '../_tree/styles';
import { useOrgTree } from '../_tree/TreeProvider';
import { LineCard, TeamItem, TeamList } from './styles';

/** No more teams than this are listed at once. More of them would push the people off a phone. */
const FEW = 4;

const countsOf = ({ memberCount, childCount }: OrgUnit): string =>
  [peopleCount(memberCount), ...(childCount === 0 ? [] : [unitCount(childCount)])].join(', ');

function TeamLink({ team }: { team: OrgUnit }): JSX.Element {
  const { select } = useOrgTree();
  return (
    <TeamItem>
      <NameLink
        href={unitHref(team.id)}
        // Opened as from the list of teams, so the page shows at once that it is on its way.
        onNavigate={(event) => {
          event.preventDefault();
          select(team.id);
        }}
      >
        {team.name}
      </NameLink>
      <Quiet>{countsOf(team)}</Quiet>
    </TeamItem>
  );
}

interface TeamsInsideProps {
  unit: OrgUnit;
  first: Answer<OrgUnitList>;
}

/** The teams right under this one, each a link to its page. Many of them wait behind the arrow. */
export function TeamsInside({ unit, first }: TeamsInsideProps): JSX.Element {
  const teams = usePages<OrgUnit>({ view: 'units', parent: unit.id }, first);
  const { items } = teams;
  const list = useRef<HTMLUListElement>(null);
  const isFew = unit.childCount <= FEW;
  return (
    <LineCard aria-label={INSIDE}>
      <Fold
        title={INSIDE}
        line={isFew ? undefined : teamsLine(items[0]?.name, unit.childCount)}
        startsOpen={isFew}
      >
        <TeamList ref={list} aria-label={INSIDE}>
          {items.map((team) => (
            <TeamLink key={team.id} team={team} />
          ))}
        </TeamList>
        <ListEnd pages={teams} moreLabel={ROW_COPY.more} list={list} />
      </Fold>
    </LineCard>
  );
}
