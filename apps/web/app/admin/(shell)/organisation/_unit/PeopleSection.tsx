'use client';

import type { OrgUnit, OrgUnitMember } from '@open-lms/contracts';
import { SearchField, Spinner, Switch } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { RowsCard, Section, SectionHead, SectionTitle } from '../../../_ui/home-styles';
import { VisuallyHidden } from '../../../_ui/parts';
import { peopleCount } from '../_copy/org-tree';
import { givenBy, memberPlaces, PEOPLE_COPY } from '../_copy/people';
import type { Pages } from '../_data/usePages';
import { ListEnd } from '../_parts/ListEnd';
import { SearchBox } from '../_tree/styles';
import { useOrgTree } from '../_tree/TreeProvider';
import { PersonRow } from './PersonRow';
import { RemoveDialog, RemoveMenu, useRemoveMember, type Removal } from './RemoveMember';
import { NoPeople, People, PeopleTools } from './styles';
import type { UnitPeople } from './usePeople';

interface Asked {
  search: string;
  below: boolean;
}

function emptyCopy({ search, below }: Asked): string {
  if (search !== '') {
    return PEOPLE_COPY.notFound;
  }
  return below ? PEOPLE_COPY.emptyBelow : PEOPLE_COPY.empty;
}

function status({ status: now, items, hasMore }: Pages<OrgUnitMember>): string {
  if (now === 'loading') {
    return PEOPLE_COPY.loading;
  }
  return `${peopleCount(items.length)} shown${hasMore ? ', and there are more' : ''}`;
}

interface MemberListProps {
  unit: OrgUnit;
  asked: Asked;
  members: Pages<OrgUnitMember>;
  linked: boolean;
  list: Removal['list'];
  /** Null for a person who may not remove anyone. */
  removal: Removal | null;
}

function MemberList(props: MemberListProps): JSX.Element {
  const { unit, asked, members, linked, list, removal } = props;
  const { state } = useOrgTree();
  const { items } = members;
  const loading = members.status === 'loading';
  return (
    <>
      <People ref={list} tabIndex={-1} aria-label={PEOPLE_COPY.list} aria-busy={loading}>
        {items.map((member) => (
          <PersonRow
            key={member.id}
            person={member}
            linked={linked}
            learning={member.learning}
            notes={[
              asked.below ? memberPlaces(member, unit, state.units) : null,
              givenBy(
                member.memberships.map((held) => held.source),
                unit.source,
              ),
            ]}
            action={
              removal ? <RemoveMenu unit={unit} member={member} removal={removal} /> : undefined
            }
          />
        ))}
      </People>
      {loading && items.length === 0 ? <Spinner /> : null}
      {members.status === 'loaded' && items.length === 0 ? (
        <NoPeople>{emptyCopy(asked)}</NoPeople>
      ) : null}
      <ListEnd pages={members} moreLabel={PEOPLE_COPY.more} list={list} />
    </>
  );
}

/** The section's name, and what narrows or widens the list, where there is enough for that. */
function PeopleHead({ unit, people }: { unit: OrgUnit; people: UnitPeople }): JSX.Element {
  return (
    <SectionHead>
      <SectionTitle>{PEOPLE_COPY.title}</SectionTitle>
      <PeopleTools>
        {unit.childCount > 0 ? (
          <Switch label={PEOPLE_COPY.below} checked={people.below} onChange={people.setBelow} />
        ) : null}
        {people.searchable ? (
          <SearchBox role="search">
            <SearchField
              size="md"
              aria-label={PEOPLE_COPY.search}
              placeholder={PEOPLE_COPY.searchHint}
              value={people.text}
              maxLength={100}
              debounceMs={300}
              onChange={people.setText}
            />
          </SearchBox>
        ) : null}
      </PeopleTools>
    </SectionHead>
  );
}

interface PeopleSectionProps {
  unit: OrgUnit;
  people: UnitPeople;
  linked: boolean;
  /** Whether the viewer may remove people from here. The API decides in the end. */
  canManage: boolean;
}

/** The people placed in a team and, when asked, in the teams inside it. */
export function PeopleSection(props: PeopleSectionProps): JSX.Element {
  const { unit, people, linked, canManage } = props;
  const { members, changes, text, below } = people;
  const removal = useRemoveMember(changes, members.items);
  return (
    <Section aria-label={PEOPLE_COPY.title}>
      <PeopleHead unit={unit} people={people} />
      <RowsCard>
        <VisuallyHidden role="status">{status(members)}</VisuallyHidden>
        <MemberList
          unit={unit}
          asked={{ search: text.trim(), below }}
          members={members}
          linked={linked}
          list={removal.list}
          removal={canManage ? removal : null}
        />
      </RowsCard>
      <RemoveDialog unit={unit} removal={removal} busy={changes.busy} />
    </Section>
  );
}
