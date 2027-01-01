'use client';

import type { Group } from '@open-lms/contracts';
import { EmptyState, Notice, PageHeader, SearchIcon } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { useCleanAddress } from '../../../../_list/paging';
import { GiveCourse } from '../../../courses/_assigned/GiveCourse';
import { Said } from '../../../courses/_assigned/Said';
import { ProblemCard } from '../../../../_list/ProblemCard';
import { ActionLink, Card, PageStack } from '../../../../_ui/parts';
import { BackTo } from '../../_person/BackTo';
import * as L from '../../_person/layout';
import { CREATED, KEEPER_COPY, memberCount, READ_ONLY_NOTE, SYNCED_NOTE } from '../_copy/groups';
import { GROUPS_PATH, membersHref } from '../_list/list-state';
import { AddPeople } from './AddPeople';
import { PageMessage } from './ChangeMessage';
import { DeleteSection } from './DeleteSection';
import { DetailsSection } from './DetailsSection';
import { DirectorySection } from './DirectorySection';
import type { GroupView, MembersView } from './load';
import { MembersList } from './MembersList';
import { groupAbilities, keptBy } from './rules';
import * as S from './styles';
import { useGroupChanges, type GroupChanges } from './useGroupChanges';

const NOTES = { read_only: READ_ONLY_NOTE, synced: SYNCED_NOTE } as const;

const BACK = <BackTo href={GROUPS_PATH} label="Groups" />;

/** No group at this address, or it was deleted while the page was open. */
function Missing({ title }: { title: string }): JSX.Element {
  return (
    <PageStack>
      <PageHeader title={title} breadcrumbs={BACK} />
      <Card>
        <EmptyState
          icon={<SearchIcon />}
          title="No group is at this address"
          body="It may have been deleted, or the link may be mistyped."
          action={<ActionLink href={GROUPS_PATH}>Back to groups</ActionLink>}
        />
      </Card>
    </PageStack>
  );
}

interface GroupHeadProps {
  group: Group;
  canAdd: boolean;
  canGiveCourse: boolean;
  changes: GroupChanges;
}

/** The group's name, how many are in it, who keeps it and what it is for. */
function GroupHead({ group, canAdd, canGiveCourse, changes }: GroupHeadProps): JSX.Element {
  const [said, setSaid] = useState<string | null>(null);
  const { id, name, memberCount: size } = group;
  return (
    <L.Top>
      {BACK}
      <S.HeadRow>
        <L.HeadText>
          <L.HeadName>{group.name}</L.HeadName>
          <L.HeadLine>
            {memberCount(group.memberCount)} · {KEEPER_COPY[keptBy(group.source)].label}
          </L.HeadLine>
          {canAdd && group.directoryPath ? (
            <L.HeadLine>
              Directory group · <bdi style={{ whiteSpace: 'pre-wrap' }}>{group.directoryPath}</bdi>
            </L.HeadLine>
          ) : null}
          {group.description === null ? null : (
            <L.HeadLine style={{ whiteSpace: 'pre-line' }}>{group.description}</L.HeadLine>
          )}
        </L.HeadText>
        <S.HeadActions>
          {canGiveCourse ? (
            <GiveCourse group={{ kind: 'group', id, name, memberCount: size }} onSaid={setSaid} />
          ) : null}
          {canAdd ? <AddPeople groupId={group.id} changes={changes} /> : null}
        </S.HeadActions>
      </S.HeadRow>
      <S.SaidRow>
        <Said text={said} />
      </S.SaidRow>
    </L.Top>
  );
}

interface OneGroupProps {
  group: Group;
  members: MembersView;
  canManage: boolean;
  canGiveCourse: boolean;
  refusedSearch: boolean;
  created: boolean;
  onLeaving: (leaving: boolean) => void;
}

function OneGroup(props: OneGroupProps): JSX.Element {
  const { group, members, canManage, canGiveCourse, refusedSearch, created, onLeaving } = props;
  const changes = useGroupChanges();
  const abilities = groupAbilities(group.source, canManage);
  const recovered = members.kind === 'rows' && members.recovered;
  useCleanAddress(created || recovered || refusedSearch, membersHref(group.id, members.state));
  return (
    <L.Page>
      <GroupHead {...{ group, canGiveCourse, changes }} canAdd={abilities.add} />
      {created ? <Notice tone="info">{CREATED}</Notice> : null}
      {abilities.limit ? <Notice tone="neutral">{NOTES[abilities.limit]}</Notice> : null}
      <PageMessage changes={changes} shown={group} />
      <section aria-label="Members">
        <MembersList view={members} {...{ group, abilities, changes, refusedSearch }} />
      </section>
      <S.QuietActions>
        <DetailsSection group={group} canEdit={abilities.edit} changes={changes} />
        {abilities.edit && group.directoryPath !== undefined ? (
          <DirectorySection id={group.id} path={group.directoryPath} changes={changes} />
        ) : null}
        {abilities.delete ? (
          <DeleteSection group={group} changes={changes} onLeaving={onLeaving} />
        ) : null}
      </S.QuietActions>
    </L.Page>
  );
}

export interface GroupScreenProps {
  view: GroupView;
  /** From `/me`: only decides what is offered; the API decides what is done. */
  canManage: boolean;
  /** May assign courses, as the course page's Assign button asks. */
  canGiveCourse?: boolean;
  /** The address asked for a member search the API would refuse. */
  refusedSearch?: boolean;
  /** The address says this group was just made. */
  created?: boolean;
}

function useGroupLeaving(view: GroupView) {
  // A group this page has shown and now cannot find was deleted while it was open.
  const id = view.kind === 'group' ? view.group.id : null;
  const [shown, setShown] = useState(id);
  const [leaving, setLeaving] = useState(false);
  if (id !== null && shown !== id) {
    setShown(id);
    setLeaving(false);
  }
  if (shown === null) {
    return { missingTitle: 'This group does not exist', setLeaving };
  }
  const missingTitle = leaving ? 'This group was deleted' : 'This group no longer exists';
  return { missingTitle, setLeaving };
}

/** One group's page: the group and its people, or why there is none to show. */
export function GroupScreen(props: GroupScreenProps): JSX.Element {
  const { view, canManage, canGiveCourse = false, refusedSearch = false, created = false } = props;
  const { missingTitle, setLeaving } = useGroupLeaving(view);
  if (view.kind === 'missing') {
    return <Missing title={missingTitle} />;
  }
  if (view.kind === 'problem') {
    return (
      <PageStack>
        <PageHeader title="Group" breadcrumbs={BACK} />
        <ProblemCard problem={view.problem} rows="groups" clearHref={GROUPS_PATH} />
      </PageStack>
    );
  }
  return (
    <OneGroup
      group={view.group}
      members={view.members}
      canManage={canManage}
      canGiveCourse={canGiveCourse}
      refusedSearch={refusedSearch}
      created={created}
      onLeaving={setLeaving}
    />
  );
}
